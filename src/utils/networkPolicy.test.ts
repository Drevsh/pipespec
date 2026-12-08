import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import { buildExportManifest, generateWorkflowMarkdown } from './workflowGenerator';
import { buildMultiWorkflowExportManifest } from './multiWorkflowExporter';
import { applySharedNetworkPolicy, loadSharedNetworkPolicy, parseNetworkPolicy, saveSharedNetworkPolicy } from './networkPolicy';

function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => Array.from(entries.keys())[index] ?? null,
    removeItem: (key) => { entries.delete(key); },
    setItem: (key, value) => { entries.set(key, value); },
  };
}

test('shared policy starts deny-all, persists, and rejects disabled or corrupt data', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadSharedNetworkPolicy(storage), { enabled: true, destinations: [] });
  const policy = {
    enabled: true,
    destinations: [{ host: 'api.internal', port: 443, protocol: 'https' as const, path: '/jobs', operations: ['GET'] }],
  };
  saveSharedNetworkPolicy(storage, policy);
  assert.deepEqual(loadSharedNetworkPolicy(storage), policy);
  assert.throws(() => saveSharedNetworkPolicy(storage, { enabled: false, destinations: [] }), /must be enabled/);
  storage.setItem(storage.key(0)!, '{');
  assert.throws(() => loadSharedNetworkPolicy(storage), /not valid JSON/);
});

test('shared policy overrides legacy policies in previews and single and multi-workflow exports', () => {
  const shared = {
    enabled: true,
    destinations: [{ host: 'shared.internal', port: 5432, protocol: 'tcp' as const, operations: ['CONNECT'] }],
  };
  const first = createInitialPipelineState();
  const second = createInitialPipelineState();
  first.workflow.slug = 'first';
  second.workflow.slug = 'second';
  first.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'old.internal', port: 80, protocol: 'http', path: '/', operations: ['GET'] }],
  };
  second.workflow.networkPolicy = { enabled: false, destinations: [] };
  const applied = [first, second].map((state) => applySharedNetworkPolicy(state, shared));
  assert.match(generateWorkflowMarkdown(applied[0]), /shared\.internal:5432/);
  const single = buildExportManifest(applied[0]);
  assert.match(single.find((entry) => entry.path === 'WORKFLOW.md')!.content, /shared\.internal:5432/);
  assert.deepEqual(JSON.parse(single.find((entry) => entry.path === 'pipeline.json')!.content).workflow.networkPolicy, shared);
  const records = applied.map((state, index) => ({ id: `wf-${index}`, updatedAt: '', state }));
  const multi = buildMultiWorkflowExportManifest(records);
  for (const path of ['WORKFLOW.md', 'workflows/first.md', 'workflows/second.md']) {
    const markdown = multi.entries.find((entry) => entry.path === path)!.content;
    assert.match(markdown, /shared\.internal:5432/);
    assert.doesNotMatch(markdown, /old\.internal/);
  }
  const snapshot = JSON.parse(multi.entries.find((entry) => entry.path === 'pipelines.json')!.content);
  assert.deepEqual(snapshot.workflows.map((workflow: { workflow: { networkPolicy: unknown } }) => workflow.workflow.networkPolicy), [shared, shared]);
  assert.equal(first.workflow.networkPolicy.destinations[0].host, 'old.internal');
});

test('network policy validates exact destinations and operations', () => {
  const policy = {
    enabled: true,
    destinations: [
      { host: 'api.internal', port: 443, protocol: 'https', path: '/v1/jobs', operations: ['GET', 'POST'] },
      { host: '192.168.1.12', port: 5432, protocol: 'tcp', operations: ['CONNECT'] },
    ],
  };
  assert.deepEqual(parseNetworkPolicy(policy), policy);
  for (const destination of [
    { ...policy.destinations[0], host: '*.internal' },
    { ...policy.destinations[0], host: 'user:secret@api.internal' },
    { ...policy.destinations[0], port: 65536 },
    { ...policy.destinations[0], path: '/v1/../secret' },
    { ...policy.destinations[0], path: '/v1?token=secret' },
    { ...policy.destinations[0], operations: ['GET', 'INVALID'] },
    { ...policy.destinations[1], operations: ['GET'] },
  ]) {
    assert.throws(() => parseNetworkPolicy({ enabled: true, destinations: [destination] }), /Invalid network destination/);
  }
  assert.throws(() => parseNetworkPolicy({ enabled: 'yes', destinations: [] }), /Invalid network policy/);
});
