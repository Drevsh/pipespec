import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { migrateAdmin } from './migrateAdmin.ts';
import { verifyPassword } from '../server/adminAuthHelpers.ts';

test('admin migration preserves all resources, transfers owners, and can be rerun', {
  skip: process.env.PIPESPEC_TEST_DATABASE !== '1',
}, async () => {
  const client = new Client({
    host: process.env.SQL_HOST, database: process.env.SQL_DB_NAME,
    user: process.env.SQL_ADMIN_USER, password: process.env.SQL_ADMIN_PASSWORD,
    connectionTimeoutMillis: 10_000,
  });
  const schema = `test_admin_${randomBytes(8).toString('hex')}`;
  const password = randomBytes(16).toString('hex');
  const migrationDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'drizzle');
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    const initial = await readFile(path.join(migrationDir, '0000_workspace_schema.sql'), 'utf8');
    await client.query(initial.replaceAll('"public"."users"', `"${schema}"."users"`));
    await client.query(await readFile(path.join(migrationDir, '0001_workspace_agents.sql'), 'utf8'));
    await client.query(`
      INSERT INTO users (uid, email) VALUES ('old-a', 'a@example.test'), ('old-b', 'b@example.test');
      INSERT INTO definitions (id, owner_id, kind, name, filename, content, content_hash)
        VALUES ('def-1', 'old-a', 'skill', 'Skill', 'SKILL.md', 'original content', 'hash');
      INSERT INTO mcp_servers (id, owner_id, key, name, content_hash)
        VALUES ('mcp-1', 'old-b', 'test', 'MCP', 'hash');
      INSERT INTO workflows (id, owner_id, title, slug, client_updated_at, content_hash)
        VALUES ('wf-1', 'old-a', 'Workflow', 'workflow', 'now', 'hash');
      INSERT INTO workflow_collections (id, owner_id, name, slug, workflow_ids, client_updated_at, content_hash)
        VALUES ('col-1', 'old-b', 'Workspace', 'workspace', '["wf-1"]', 'now', 'hash');
      INSERT INTO binary_files (id, owner_id, name, filename, size_bytes, content)
        VALUES ('file-1', 'old-a', 'File', 'file.bin', 4, decode('0001feff', 'hex'));
      INSERT INTO skill_catalogs (id, owner_id, url) VALUES ('cat-1', 'old-b', 'https://example.test/');
      INSERT INTO api_keys (id, owner_id, name, key_prefix, key_hash)
        VALUES ('key-1', 'old-a', 'Key', 'prefix', 'hash');
      INSERT INTO sync_events (resource_type, resource_id, action, actor_id)
        VALUES ('definition', 'def-1', 'upsert', 'old-a');
    `);
    const result = await migrateAdmin(client, password);
    assert.ok(Object.values(result).every((table) => table.count === 1));
    const { rows: users } = await client.query('SELECT uid, password_hash FROM users');
    assert.equal(users.length, 1);
    assert.equal(users[0].uid, 'admin');
    assert.equal(verifyPassword(password, users[0].password_hash), true);
    const { rows: bytes } = await client.query('SELECT content FROM binary_files');
    assert.deepEqual(bytes[0].content, Buffer.from([0, 1, 254, 255]));
    const { rows: events } = await client.query('SELECT actor_id FROM sync_events');
    assert.equal(events.length, 7);
    assert.ok(events.every((event) => event.actor_id === 'admin'));
    await assert.rejects(client.query("INSERT INTO users (uid, email) VALUES ('other', '')"), { code: '23514' });
    assert.deepEqual(await migrateAdmin(client, password), result);
  } finally {
    await client.query('SET search_path TO public');
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  }
});
