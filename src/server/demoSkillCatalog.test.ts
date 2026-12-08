import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { fetchSkillCatalog } from '../features/skillCatalog/skillCatalog';
import { createDemoSkillCatalogRouter } from './demoSkillCatalog';

test('demo catalog serves two skills that the catalog importer can read', async () => {
  const app = express();
  app.use('/api/demo-skill-catalog', createDemoSkillCatalogRouter());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  try {
    const port = (server.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}/api/demo-skill-catalog/`;
    const index = await fetch(`${url}index.json`, { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(index.headers.get('access-control-allow-origin'), '*');
    const result = await fetchSkillCatalog(url);
    assert.deepEqual(result.definitions.map((skill) => skill.name), ['code-review', 'test-planning']);
    assert.deepEqual(result.omittedFiles, []);
    assert.ok(result.definitions.every((skill) => skill.description && skill.content.includes('# ')));
    const missing = await fetch(`${url}unknown/SKILL.md`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
