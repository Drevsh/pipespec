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

test('shared policy starts deny-all, persists enabled and disabled settings, and rejects corrupt data', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadSharedNetworkPolicy(storage), { enabled: true, destinations: [] });
  const policy = {
    enabled: true,
    destinations: [{ host: 'api.internal', port: 443, protocol: 'https' as const, path: '/jobs', operations: ['GET'] }],
  };
  saveSharedNetworkPolicy(storage, policy);
  assert.deepEqual(loadSharedNetworkPolicy(storage), policy);
  const disabled = { ...policy, enabled: false };
  saveSharedNetworkPolicy(storage, disabled);
  assert.deepEqual(loadSharedNetworkPolicy(storage), disabled);
  saveSharedNetworkPolicy(storage, { ...loadSharedNetworkPolicy(storage), enabled: true });
  assert.deepEqual(loadSharedNetworkPolicy(storage), policy);
  storage.setItem(storage.key(0)!, '{');
  assert.throws(() => loadSharedNetworkPolicy(storage), /not valid JSON/);
});

test('disabled shared policy omits legacy restrictions from all previews, exports, and snapshots', () => {
  const first = createInitialPipelineState();
  const second = createInitialPipelineState();
  first.workflow.slug = 'first';
  second.workflow.slug = 'second';
  const policy = {
    enabled: false,
    destinations: [{ host: 'saved.internal', protocol: 'https' as const, path: '/', operations: ['GET'] }],
  };
  for (const state of [first, second]) {
    state.workflow.networkPolicy = { ...policy, enabled: true };
  }
  const applied = [first, second].map((state) => applySharedNetworkPolicy(state, policy));
  assert.equal(applied[0].workflow.networkPolicy, undefined);
  assert.match(generateWorkflowMarkdown(first), /## Air-gapped network policy/);
  assert.doesNotMatch(generateWorkflowMarkdown(applied[0]), /## Air-gapped network policy|saved\.internal/);
  const records = applied.map((state, index) => ({ id: `wf-${index}`, updatedAt: '', state }));
  for (const harness of ['generic', 'opencode', 'claude-code', 'github-copilot'] as const) {
    for (const entries of [
      buildExportManifest(applied[0], { harness }),
      buildMultiWorkflowExportManifest(records, { harness }).entries,
    ]) {
      for (const entry of entries.filter((item) => item.path.endsWith('.md'))) {
        assert.doesNotMatch(entry.content, /## Air-gapped network policy|saved\.internal/);
      }
      const config = entries.find((entry) => entry.path === 'opencode.json');
      if (config) {
        const parsed = JSON.parse(config.content);
        assert.equal(parsed.permissions, undefined);
        assert.equal(parsed.policies, undefined);
      }
      const singleSnapshot = entries.find((entry) => entry.path === 'pipeline.json');
      if (singleSnapshot) assert.equal(JSON.parse(singleSnapshot.content).workflow.networkPolicy, undefined);
      const multiSnapshot = entries.find((entry) => entry.path === 'pipelines.json');
      if (multiSnapshot) {
        assert.ok(JSON.parse(multiSnapshot.content).workflows.every((workflow: { workflow: { networkPolicy?: unknown } }) => workflow.workflow.networkPolicy === undefined));
      }
    }
  }
  assert.deepEqual(applySharedNetworkPolicy(applied[0], { ...policy, enabled: true }).workflow.networkPolicy, { ...policy, enabled: true });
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

test('destinations without a port persist and explicitly permit any port', () => {
  const policy = {
    enabled: true,
    destinations: [
      { host: 'api.internal', protocol: 'https' as const, path: '/jobs', operations: ['GET'] },
      { host: 'db.internal', protocol: 'tcp' as const, operations: ['CONNECT'] },
    ],
  };
  const storage = memoryStorage();
  saveSharedNetworkPolicy(storage, policy);
  assert.deepEqual(loadSharedNetworkPolicy(storage), policy);
  const state = applySharedNetworkPolicy(createInitialPipelineState(), policy);
  const entries = buildExportManifest(state);
  const markdown = entries.find((entry) => entry.path === 'WORKFLOW.md')!.content;
  assert.match(markdown, /`api\.internal` \(any port\)/);
  assert.match(markdown, /`db\.internal` \(any port\)/);
  assert.deepEqual(JSON.parse(entries.find((entry) => entry.path === 'pipeline.json')!.content).workflow.networkPolicy, policy);
  for (const port of [0, -1, 65536, 1.5, '443', null]) {
    assert.throws(() => parseNetworkPolicy({
      enabled: true,
      destinations: [{ ...policy.destinations[0], port }],
    }), /port must be between/);
  }
});

test('OpenCode export applies allowed GET URLs to permissions and policies without MCP servers', () => {
  const state = createInitialPipelineState();
  state.mcpServers = [];
  state.workflow.mcpServerIds = [];
  state.workflow.networkPolicy = {
    enabled: true,
    destinations: [
      { host: 'api.internal', port: 443, protocol: 'https', path: '/jobs', operations: ['GET'] },
      { host: 'local.internal', protocol: 'http', path: '/', operations: ['GET'] },
      { host: 'example.de', protocol: 'https', path: '/', operations: ['GET'] },
      { host: 'other.internal', port: 8080, protocol: 'http', path: '/data', operations: ['POST', 'GET'] },
      { host: 'post.internal', protocol: 'https', path: '/', operations: ['POST'] },
      { host: 'db.internal', protocol: 'tcp', operations: ['CONNECT'] },
    ],
  };
  const entries = buildExportManifest(state, { harness: 'opencode', includeBothCopilotAndOpenCodeMcp: false });
  const configEntries = entries.filter((entry) => entry.path === 'opencode.json');
  assert.equal(configEntries.length, 1);
  const config = JSON.parse(configEntries[0].content);
  assert.deepEqual(config.mcp.servers, {});
  const urls = [
    'https://api.internal/jobs', 'https://api.internal:443/jobs',
    'http://local.internal/', 'https://example.de/', 'http://other.internal:8080/data',
  ];
  assert.deepEqual(config.permissions, [
    ...['webfetch', 'websearch', 'browser', 'execute'].map((action) => ({
      action, resource: '*', effect: 'deny',
    })),
    ...urls.map((resource) => ({ action: 'webfetch', resource, effect: 'allow' })),
  ]);
  assert.deepEqual(config.policies, [
    ...['webfetch', 'websearch', 'browser', 'execute'].map((action) => ({
      action: 'tool.use', resource: `${action}:*`, effect: 'deny',
    })),
    ...urls.map((resource) => ({ action: 'tool.use', resource: `webfetch:${resource}`, effect: 'allow' })),
  ]);
  assert.doesNotMatch(configEntries[0].content, /post\.internal|db\.internal/);
  const decision = (rules: { resource: string; effect: string }[], resource: string) =>
    rules.filter((rule) => {
      const pattern = rule.resource.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
      return new RegExp(`^${pattern}$`).test(resource);
    }).at(-1)?.effect;
  for (const [url, expected] of [
    ['https://api.internal/jobs', 'allow'],
    ['https://api.internal:443/jobs', 'allow'],
    ['https://api.internal/jobs?secret=1', 'deny'],
    ['https://api.internal/jobs/child', 'deny'],
    ['https://api.internal.evil/jobs', 'deny'],
    ['http://local.internal:8080/', 'deny'],
    ['http://local.internal:80/', 'deny'],
    ['https://example.de/', 'allow'],
    ['https://example.de:443/', 'deny'],
    ['http://other.internal:8080/data', 'allow'],
  ]) {
    assert.equal(decision(config.permissions.filter((rule: { action: string }) => rule.action === 'webfetch'), url), expected);
    assert.equal(decision(config.policies, `webfetch:${url}`), expected);
  }
  assert.equal(configEntries[0].sizeBytes, new TextEncoder().encode(configEntries[0].content).length);

  const githubOnly = buildExportManifest(state, { harness: 'github-copilot', includeBothCopilotAndOpenCodeMcp: false });
  assert.equal(githubOnly.some((entry) => entry.path === 'opencode.json'), false);
  state.workflow.networkPolicy = { enabled: false, destinations: [] };
  assert.equal(buildExportManifest(state, { harness: 'opencode' }).some((entry) => entry.path === 'opencode.json'), false);
  state.workflow.networkPolicy = { enabled: true, destinations: [] };
  const empty = JSON.parse(buildExportManifest(state, { harness: 'opencode' }).find((entry) => entry.path === 'opencode.json')!.content);
  assert.equal(empty.permissions.some((rule: { effect: string }) => rule.effect === 'allow'), false);
  assert.equal(empty.policies.some((rule: { effect: string }) => rule.effect === 'allow'), false);
});

test('merged OpenCode export applies shared allowed URLs but denies fetch for differing policies', () => {
  const first = createInitialPipelineState();
  const second = createInitialPipelineState();
  first.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'api.internal', port: 8443, protocol: 'https', path: '/jobs', operations: ['GET'] }],
  };
  second.workflow.networkPolicy = first.workflow.networkPolicy;
  const records = [first, second].map((state, index) => ({ id: `wf-${index}`, updatedAt: '', state }));
  let entries = buildMultiWorkflowExportManifest(records, { harness: 'opencode' }).entries;
  const configs = entries.filter((entry) => entry.path === 'opencode.json');
  assert.equal(configs.length, 1);
  const config = JSON.parse(configs[0].content);
  assert.ok(Object.keys(config.mcp.servers).length > 0);
  assert.ok(config.permissions.some((rule: { action: string; effect: string }) =>
    rule.action === 'webfetch' && rule.effect === 'deny'));
  assert.ok(config.permissions.some((rule: { resource: string; effect: string }) =>
    rule.resource === 'https://api.internal:8443/jobs' && rule.effect === 'allow'));

  for (const otherPolicy of [
    { enabled: false, destinations: [] },
    { enabled: true, destinations: [{ host: 'other.internal', protocol: 'https' as const, path: '/', operations: ['GET'] }] },
  ]) {
    second.workflow.networkPolicy = otherPolicy;
    entries = buildMultiWorkflowExportManifest(records, { harness: 'opencode' }).entries;
    const restricted = JSON.parse(entries.find((entry) => entry.path === 'opencode.json')!.content);
    assert.equal(restricted.permissions.some((rule: { action: string; effect: string }) =>
      rule.action === 'webfetch' && rule.effect === 'allow'), false);
    assert.equal(restricted.policies.some((rule: { resource: string; effect: string }) =>
      rule.resource.startsWith('webfetch:') && rule.effect === 'allow'), false);
  }
});
