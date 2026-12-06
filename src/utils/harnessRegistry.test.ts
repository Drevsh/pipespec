import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarkdownDefinition, McpServerConfig } from '../types/pipeline';
import {
  HARNESS_ADAPTERS,
  getHarnessAdapter,
  getHarnessAdapterForWorkflow,
  listHarnessAdapters,
} from './harnessRegistry';

const SAMPLE_AGENT: MarkdownDefinition = {
  id: 'agent-arch',
  kind: 'agent',
  name: 'Architecture Agent',
  filename: 'architecture-agent.md',
  description: 'Designs technical specs.',
  content: `---\nname: architecture-agent\ndescription: Designs technical specs.\nmode: subagent\n---\n\n# Architecture Agent\n`,
  tags: [],
};

const SAMPLE_SKILL: MarkdownDefinition = {
  id: 'skill-tests',
  kind: 'skill',
  name: 'Unit Testing',
  filename: 'unit-testing.md',
  description: 'Writes deterministic unit tests.',
  content: `---\nname: unit-testing\ndescription: Writes deterministic unit tests.\n---\n\n# Unit Testing\n`,
  tags: [],
};

const OPENCODE_ONLY_MCP: McpServerConfig = {
  id: 'mcp-oc-only',
  key: 'local-fs',
  name: 'Local FS',
  description: 'OpenCode only',
  opencodeJson: JSON.stringify({
    type: 'local',
    command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
  }),
};

const DUAL_MCP: McpServerConfig = {
  id: 'mcp-dual',
  key: 'github',
  name: 'GitHub',
  description: 'Dual harness MCP',
  opencodeJson: JSON.stringify({
    type: 'remote',
    url: 'https://api.githubcopilot.com/mcp/',
    headers: { Authorization: 'Bearer {env:GITHUB_TOKEN}' },
  }),
  githubJson: JSON.stringify({
    type: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    headers: { Authorization: 'Bearer ${input:githubToken}' },
  }),
};

test('listHarnessAdapters returns all 4 adapters with matching metadata', () => {
  const adapters = listHarnessAdapters();
  assert.equal(adapters.length, 4);
  assert.deepEqual(
    adapters.map((a) => a.id),
    ['generic', 'opencode', 'claude-code', 'github-copilot'],
  );
  assert.equal(HARNESS_ADAPTERS.opencode.defaultMcpConfigPath, 'opencode.json');
  assert.equal(HARNESS_ADAPTERS['github-copilot'].defaultMcpConfigPath, '.vscode/mcp.json');
  assert.equal(HARNESS_ADAPTERS['claude-code'].defaultMcpConfigPath, '.mcp.json');
});

test('resolveDefinitionPath routes agents and skills cleanly per harness', () => {
  assert.equal(
    getHarnessAdapter('opencode').resolveDefinitionPath(SAMPLE_AGENT),
    '.opencode/agents/architecture-agent.md',
  );
  assert.equal(
    getHarnessAdapter('github-copilot').resolveDefinitionPath(SAMPLE_AGENT),
    '.github/agents/architecture-agent.agent.md',
  );
  assert.equal(
    getHarnessAdapter('claude-code').resolveDefinitionPath(SAMPLE_SKILL),
    '.claude/skills/unit-testing/SKILL.md',
  );
  assert.equal(
    getHarnessAdapter('generic').resolveDefinitionPath(SAMPLE_AGENT),
    'agents/architecture-agent.md',
  );
});

test('validateFrontmatter validates against the right standard per harness', () => {
  const ocReport = getHarnessAdapter('opencode').validateFrontmatter(SAMPLE_AGENT);
  assert.ok(ocReport);
  assert.equal(ocReport.valid, true);

  const ghReport = getHarnessAdapter('github-copilot').validateFrontmatter(SAMPLE_SKILL);
  assert.ok(ghReport);
  assert.equal(ghReport.valid, true);

  assert.equal(getHarnessAdapter('generic').validateFrontmatter(SAMPLE_AGENT), null);
});

test('checkMcpCompatibility and validateMcpJson enforce harness-specific rules', () => {
  const ocAdapter = getHarnessAdapterForWorkflow('opencode');
  const ghAdapter = getHarnessAdapterForWorkflow('github-claude');

  assert.equal(ocAdapter.checkMcpCompatibility(OPENCODE_ONLY_MCP).supported, true);
  assert.equal(ghAdapter.checkMcpCompatibility(OPENCODE_ONLY_MCP).supported, false);

  const ocWrongSchema = ocAdapter.validateMcpJson(
    JSON.stringify({ type: 'stdio', command: 'npx', args: ['-y', 'pkg'] }),
  );
  assert.equal(ocWrongSchema.valid, false);
  assert.ok(ocWrongSchema.warnings.length > 0);

  const ghValidSchema = ghAdapter.validateMcpJson(
    JSON.stringify({ type: 'stdio', command: 'npx', args: ['-y', 'pkg'] }),
  );
  assert.equal(ghValidSchema.valid, true);
});

test('serializeMcpConfig and buildMcpFiles emit valid JSON payloads for each harness', () => {
  const ocJson = JSON.parse(getHarnessAdapter('opencode').serializeMcpConfig([DUAL_MCP]));
  assert.ok(ocJson.mcp.servers.github);

  const ghJson = JSON.parse(getHarnessAdapter('github-copilot').serializeMcpConfig([DUAL_MCP]));
  assert.ok(ghJson.servers.github);
  assert.equal(ghJson.inputs.length, 1);
  assert.equal(ghJson.inputs[0].id, 'githubToken');

  const claudeJson = JSON.parse(getHarnessAdapter('claude-code').serializeMcpConfig([DUAL_MCP]));
  assert.equal(
    claudeJson.mcpServers.github.headers.Authorization,
    'Bearer ${GITHUB_TOKEN}',
  );

  const singleExport = getHarnessAdapter('github-copilot').buildMcpFiles([DUAL_MCP], false);
  assert.deepEqual(
    singleExport.map((f) => f.path),
    ['.vscode/mcp.json'],
  );
});
