import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { Client, Pool } from 'pg';
import express from 'express';
import JSZip from 'jszip';
import { hashSessionToken } from './adminAuthHelpers.ts';
import { createInitialPipelineState } from '../data/starterLibrary.ts';

test('catalog imports persist attached bytes atomically and export them beside SKILL.md', {
  skip: process.env.PIPESPEC_TEST_DATABASE !== '1',
}, async () => {
  const credentials = {
    host: process.env.SQL_HOST, database: process.env.SQL_DB_NAME,
    user: process.env.SQL_ADMIN_USER, password: process.env.SQL_ADMIN_PASSWORD,
    connectionTimeoutMillis: 10_000,
  };
  const client = new Client(credentials);
  const schema = `test_catalog_${randomBytes(8).toString('hex')}`;
  const migrationDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'drizzle');
  let pool: Pool | undefined;
  let server: ReturnType<express.Express['listen']> | undefined;
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    for (const migration of ['0000_workspace_schema.sql', '0001_workspace_agents.sql', '0002_admin_account.sql', '0003_skill_attached_files.sql', '0004_canvas_annotations.sql']) {
      const sql = await readFile(path.join(migrationDir, migration), 'utf8');
      await client.query(sql.replaceAll('"public"."users"', `"${schema}"."users"`));
    }
    pool = new Pool({ ...credentials, options: `-c search_path=${schema}` });
    global._postgresPool = pool;
    const token = randomBytes(32).toString('hex');
    await client.query('INSERT INTO auth_sessions VALUES ($1, $2, $3)', [
      hashSessionToken(token), 'admin', new Date(Date.now() + 60_000),
    ]);
    const { createCatalogV1Router } = await import('./catalogV1Routes.ts');
    const { createBinaryFileRouter } = await import('./binaryFileRoutes.ts');
    const app = express();
    app.use('/api/v1/binary-files', createBinaryFileRouter());
    app.use('/api/v1', createCatalogV1Router());
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server!.once('listening', resolve);
      server!.once('error', reject);
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const definition = {
      id: 'skill-git-release', kind: 'skill', name: 'git-release', filename: 'git-release.md',
      description: 'Release checklist', tags: [],
      content: '---\nname: git-release\ndescription: Release checklist\n---\nFollow references/release-policy.md.',
      attachedFiles: [
        { binaryFileId: 'file-release-policy', relativePath: 'references/release-policy.md' },
        { binaryFileId: 'file-template', relativePath: 'assets/template.bin' },
      ],
    };
    const files = [
      { id: 'file-release-policy', skillId: definition.id, path: 'references/release-policy.md',
        mimeType: 'text/markdown', contentBase64: Buffer.from('Release policy').toString('base64') },
      { id: 'file-template', skillId: definition.id, path: 'assets/template.bin',
        mimeType: 'application/octet-stream', contentBase64: Buffer.from([0, 1, 254, 255]).toString('base64') },
    ];
    const sendImport = (content = definition.content) => fetch(`${base}/definitions/import-catalog-skills`, {
      method: 'POST', headers, body: JSON.stringify({ definitions: [{ ...definition, content }], files }),
    });
    const imported = await sendImport();
    assert.equal(imported.status, 200);
    const result = await imported.json();
    assert.deepEqual(result.saved[0].attachedFiles, definition.attachedFiles);
    assert.equal(result.files.length, 2);
    const restored = await (await fetch(`${base}/definitions/${definition.id}`)).json();
    assert.deepEqual(restored.definition.attachedFiles, definition.attachedFiles);
    assert.deepEqual((await client.query("SELECT content FROM binary_files WHERE id='file-template'")).rows[0].content, Buffer.from([0, 1, 254, 255]));
    const downloaded = await fetch(`${base}/binary-files/file-template/content`);
    assert.equal(downloaded.status, 200);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), Buffer.from([0, 1, 254, 255]));
    files[0].contentBase64 = Buffer.from('Release policy v2').toString('base64');
    assert.equal((await sendImport()).status, 200);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM binary_files')).rows[0].count, 2);

    const state = createInitialPipelineState();
    state.workflow.globalSkillIds = [definition.id];
    const savedWorkflow = await fetch(`${base}/workflows`, {
      method: 'POST', headers,
      body: JSON.stringify({ id: 'workflow-release', updatedAt: new Date().toISOString(), state }),
    });
    assert.equal(savedWorkflow.status, 201);
    const bundle = await fetch(`${base}/workflows/workflow-release/bundle?harness=opencode&format=zip`);
    assert.equal(bundle.status, 200);
    const zip = await JSZip.loadAsync(await bundle.arrayBuffer());
    assert.match(await zip.file('.opencode/skills/git-release/SKILL.md')!.async('string'), /references\/release-policy.md/);
    assert.equal(await zip.file('.opencode/skills/git-release/references/release-policy.md')!.async('string'), 'Release policy v2');
    assert.deepEqual(await zip.file('.opencode/skills/git-release/assets/template.bin')!.async('nodebuffer'), Buffer.from([0, 1, 254, 255]));

    await client.query("ALTER TABLE definitions ADD CONSTRAINT test_reject_content CHECK (content <> 'reject')");
    files[0].contentBase64 = Buffer.from('Must roll back').toString('base64');
    assert.equal((await sendImport('reject')).status, 500);
    assert.equal((await client.query("SELECT content FROM binary_files WHERE id='file-release-policy'")).rows[0].content.toString(), 'Release policy v2');
    const missingFile = await fetch(`${base}/definitions/import-catalog-skills`, {
      method: 'POST', headers, body: JSON.stringify({ definitions: [definition], files: [] }),
    });
    assert.equal(missingFile.status, 400);
    await client.query("UPDATE definitions SET kind='station' WHERE id='skill-git-release'");
    const skipped = await fetch(`${base}/definitions/import-catalog-skills`, {
      method: 'POST', headers,
      body: JSON.stringify({
        definitions: [{ ...definition, attachedFiles: [{ binaryFileId: 'file-skipped', relativePath: 'unused.md' }] }],
        files: [{ ...files[0], id: 'file-skipped', path: 'unused.md' }],
      }),
    });
    assert.equal(skipped.status, 200);
    assert.deepEqual((await skipped.json()).skipped, ['git-release']);
    assert.equal((await client.query("SELECT count(*)::int AS count FROM binary_files WHERE id='file-skipped'")).rows[0].count, 0);
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    global._postgresPool = undefined;
    await client.query('SET search_path TO public');
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  }
});
