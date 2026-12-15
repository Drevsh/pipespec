import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { ADMIN_UID, hashPassword } from '../server/adminAuthHelpers.ts';

const ownedTables = [
  'definitions', 'mcp_servers', 'workflows', 'workflow_collections',
  'binary_files', 'skill_catalogs', 'api_keys',
] as const;

async function snapshot(client: Client) {
  const result: Record<string, { count: number; fingerprint: string | null }> = {};
  for (const table of ownedTables) {
    const { rows } = await client.query<{ count: number; fingerprint: string | null }>(`
      SELECT count(*)::int AS count,
        md5(string_agg(md5((to_jsonb(t) - 'owner_id')::text), '' ORDER BY id)) AS fingerprint
      FROM "${table}" t
    `);
    result[table] = rows[0];
  }
  return result;
}

export async function migrateAdmin(client: Client, password: string, runtimeRole?: string) {
  if (!password || password.length > 1024) throw new Error('Provide ADMIN_PASSWORD (1-1024 characters).');
  const passwordHash = hashPassword(password);
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('pipespec-admin-migration'))");
    await client.query(`LOCK TABLE users, sync_events, ${ownedTables.map((table) => `"${table}"`).join(', ')} IN ACCESS EXCLUSIVE MODE`);
    const before = await snapshot(client);
    const applied = await client.query(`
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'users'::regclass AND conname = 'users_admin_only'
    `);
    if (!applied.rowCount) {
      const migration = await readFile(path.resolve(
        path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'drizzle', '0002_admin_account.sql',
      ), 'utf8');
      await client.query(migration);
    }
    await client.query('UPDATE users SET password_hash = $1 WHERE uid = $2', [passwordHash, ADMIN_UID]);
    await client.query('DELETE FROM auth_sessions');
    const after = await snapshot(client);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error('Data preservation verification failed; migration has been rolled back.');
    }
    for (const table of ownedTables) {
      const { rowCount } = await client.query(`SELECT 1 FROM "${table}" WHERE owner_id <> $1 LIMIT 1`, [ADMIN_UID]);
      if (rowCount) throw new Error(`Non-admin ownership remains in ${table}; migration has been rolled back.`);
    }
    const { rows: users } = await client.query('SELECT uid, password_hash IS NOT NULL AS configured FROM users');
    if (users.length !== 1 || users[0].uid !== ADMIN_UID || !users[0].configured) {
      throw new Error('Admin-only account verification failed; migration has been rolled back.');
    }
    if (runtimeRole) {
      await client.query(`GRANT SELECT, INSERT, DELETE ON auth_sessions TO ${client.escapeIdentifier(runtimeRole)}`);
    }
    await client.query('COMMIT');
    return after;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD must be set before running the migration.');
  for (const key of ['SQL_HOST', 'SQL_DB_NAME', 'SQL_USER', 'SQL_ADMIN_USER', 'SQL_ADMIN_PASSWORD']) {
    if (!process.env[key]) throw new Error(`${key} must be set before running the migration.`);
  }
  const client = new Client({
    host: process.env.SQL_HOST,
    database: process.env.SQL_DB_NAME,
    user: process.env.SQL_ADMIN_USER,
    password: process.env.SQL_ADMIN_PASSWORD,
    connectionTimeoutMillis: 15_000,
  });
  try {
    await client.connect();
    const result = await migrateAdmin(client, password, process.env.SQL_USER);
    console.log('Admin migration committed. Exactly one user remains; all resource counts and non-ownership data are unchanged.');
    console.table(Object.fromEntries(Object.entries(result).map(([table, value]) => [table, { rows: value.count }])));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error('Admin migration failed:', error);
    process.exitCode = 1;
  });
}
