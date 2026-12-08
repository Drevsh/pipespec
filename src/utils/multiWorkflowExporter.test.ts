import test from 'node:test';
import assert from 'node:assert/strict';
import { PIPELINE_PRESETS } from '../data/starterLibrary';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from './multiWorkflowExporter';
import type { SavedWorkflowRecord } from './workspaceStore';

function makeRecord(
  id: string,
  presetIndex: number,
  harness: 'opencode' | 'github-claude',
  overrides?: { title?: string; slug?: string; description?: string; mcpServerIds?: string[] },
): SavedWorkflowRecord {
  const state = PIPELINE_PRESETS[presetIndex].build(harness);
  if (overrides?.title) state.workflow.title = overrides.title;
  if (overrides?.slug) state.workflow.slug = overrides.slug;
  if (overrides?.description !== undefined) state.workflow.description = overrides.description;
  if (overrides?.mcpServerIds) state.workflow.mcpServerIds = overrides.mcpServerIds;
  return {
    id,
    updatedAt: '2026-12-06T00:00:00.000Z',
    state,
  };
}

test('single selected workflow delegates cleanly to canonical WORKFLOW.md bundle', () => {
  const rec = makeRecord('wf-1', 0, 'opencode', {
    title: 'Delivery Flow',
    slug: 'delivery-flow',
  });
  const result = buildMultiWorkflowExportManifest([rec], { harness: 'opencode' });

  assert.equal(result.summary.workflowCount, 1);
  assert.equal(result.workflows[0].workflowId, 'delivery-flow');
  assert.equal(result.workflows[0].markdownPath, 'WORKFLOW.md');
  assert.ok(result.entries.some((e) => e.path === 'WORKFLOW.md'));
  assert.ok(result.entries.some((e) => e.path === 'pipeline.json'));
  assert.equal(result.harnessMismatches.length, 0);
});

test('multi-workflow export assigns mandatory policies in every workflow and snapshot', () => {
  const first = makeRecord('wf-1', 0, 'opencode', { slug: 'first' });
  const second = makeRecord('wf-2', 0, 'opencode', { slug: 'second' });
  const base = first.state.definitions.find((def) => def.kind === 'workflow')!;
  const mandatory = { ...base, id: 'required-policy', name: 'Required policy', filename: 'required.md', mandatory: true };
  for (const record of [first, second]) {
    record.state.definitions.push(mandatory);
    record.state.workflow.workflowPolicyIds = [];
  }
  const entries = buildMultiWorkflowExportManifest([first, second]).entries;
  for (const path of ['workflows/first.md', 'workflows/second.md']) {
    assert.match(entries.find((entry) => entry.path === path)!.content, /Required policy/);
  }
  const snapshot = JSON.parse(entries.find((entry) => entry.path === 'pipelines.json')!.content);
  assert.deepEqual(snapshot.workflows.map((workflow: { workflow: { workflowPolicyIds: string[] } }) => workflow.workflow.workflowPolicyIds), [['required-policy'], ['required-policy']]);
  assert.match(entries.find((entry) => entry.path.endsWith('required.md'))!.content, /mandatory: true/);
});

test('multi-workflow export keeps network allowlists isolated per workflow', () => {
  const first = makeRecord('wf-1', 0, 'opencode', { slug: 'first' });
  const second = makeRecord('wf-2', 1, 'opencode', { slug: 'second' });
  first.state.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'first.internal', port: 443, protocol: 'https', path: '/', operations: ['GET'] }],
  };
  second.state.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'second.internal', port: 5432, protocol: 'tcp', operations: ['CONNECT'] }],
  };
  const entries = buildMultiWorkflowExportManifest([first, second]).entries;
  const index = entries.find((entry) => entry.path === 'WORKFLOW.md')!.content;
  const firstMd = entries.find((entry) => entry.path === 'workflows/first.md')!.content;
  const secondMd = entries.find((entry) => entry.path === 'workflows/second.md')!.content;
  assert.match(index, /do not combine their allowlists/);
  assert.match(firstMd, /first\.internal/);
  assert.doesNotMatch(firstMd, /second\.internal/);
  assert.match(secondMd, /second\.internal/);
  assert.doesNotMatch(secondMd, /first\.internal/);
  const snapshot = JSON.parse(entries.find((entry) => entry.path === 'pipelines.json')!.content);
  assert.deepEqual(snapshot.workflows[0].workflow.networkPolicy, first.state.workflow.networkPolicy);
});

test('merges and deduplicates stations, agents, skills, and MCP configs across multiple workflows', () => {
  const wf1 = makeRecord('wf-1', 0, 'opencode', {
    title: 'Feature Delivery',
    slug: 'feature-delivery',
    description: 'Ships product features from requirements through QA sign-off.',
    mcpServerIds: ['mcp-filesystem', 'mcp-github'],
  });
  const wf2 = makeRecord('wf-2', 1, 'opencode', {
    title: 'Research Pipeline',
    slug: 'research-pipeline',
    description: 'Synthesizes sources into verified technical briefings.',
    mcpServerIds: ['mcp-github', 'mcp-context7'],
  });

  const result = buildMultiWorkflowExportManifest([wf1, wf2], {
    harness: 'opencode',
    includeBothCopilotAndOpenCodeMcp: true,
  });

  assert.equal(result.summary.workflowCount, 2);
  assert.ok(result.entries.some((e) => e.path === 'WORKFLOW.md'));
  assert.ok(!result.entries.some((e) => e.path === 'WORKFLOWS.md'));
  assert.ok(result.entries.some((e) => e.path === 'workflows/feature-delivery.md'));
  assert.ok(result.entries.some((e) => e.path === 'workflows/research-pipeline.md'));
  assert.ok(result.entries.some((e) => e.path === 'pipelines.json'));

  // All paths must be strictly unique (zero duplicate files)
  const paths = result.entries.map((e) => e.path);
  assert.equal(new Set(paths).size, paths.length);

  // Shared agent (e.g. Pipeline Orchestrator / Systems Architect) should appear only once
  const orchestratorPaths = paths.filter((p) => p.includes('pipeline-orchestrator'));
  assert.equal(orchestratorPaths.length, 1);

  // Merged MCP configs should include union of filesystem + github + context7 without duplicates
  const opencodeJson = result.entries.find((e) => e.path === 'opencode.json');
  assert.ok(opencodeJson, 'Expected opencode.json in merged bundle');
  const parsedOc = JSON.parse(opencodeJson.content);
  assert.deepEqual(Object.keys(parsedOc.mcp.servers).sort(), [
    'context7',
    'filesystem',
    'github',
  ]);

  const vscodeMcp = result.entries.find((e) => e.path === '.vscode/mcp.json');
  assert.ok(vscodeMcp, 'Expected .vscode/mcp.json in merged bundle');
  const parsedVscode = JSON.parse(vscodeMcp.content);
  assert.deepEqual(Object.keys(parsedVscode.servers).sort(), [
    'context7',
    'filesystem',
    'github',
  ]);

  // Root WORKFLOW.md lists only the provided workflows and their descriptions
  const indexEntry = result.entries.find((e) => e.path === 'WORKFLOW.md')!;
  assert.ok(indexEntry.content.includes('Feature Delivery'));
  assert.ok(indexEntry.content.includes('`feature-delivery`'));
  assert.ok(indexEntry.content.includes('workflows/feature-delivery.md'));
  assert.ok(
    indexEntry.content.includes('Ships product features from requirements through QA sign-off.'),
  );
  assert.ok(indexEntry.content.includes('Research Pipeline'));
  assert.ok(indexEntry.content.includes('`research-pipeline`'));
  assert.ok(indexEntry.content.includes('workflows/research-pipeline.md'));
  assert.ok(
    indexEntry.content.includes('Synthesizes sources into verified technical briefings.'),
  );
  assert.ok(!indexEntry.content.includes('Merged Shared Definitions'));
  assert.ok(!indexEntry.content.includes('### MCP Servers'));
});

test('deduplicates colliding workflow slugs cleanly and flags mixed-harness mismatches', () => {
  const wf1 = makeRecord('wf-1', 0, 'opencode', {
    title: 'Release Flow',
    slug: 'release-flow',
  });
  const wf2 = makeRecord('wf-2', 0, 'github-claude', {
    title: 'Release Flow GH',
    slug: 'release-flow',
  });

  assert.equal(resolveRecommendedExportHarness([wf1, wf2]), 'generic');
  assert.equal(resolveRecommendedExportHarness([wf1]), 'opencode');
  assert.equal(resolveRecommendedExportHarness([wf2]), 'github-copilot');

  const result = buildMultiWorkflowExportManifest([wf1, wf2], {
    harness: 'opencode',
  });

  assert.deepEqual(
    result.workflows.map((w) => w.workflowId),
    ['release-flow', 'release-flow-2'],
  );
  assert.ok(result.entries.some((e) => e.path === 'workflows/release-flow.md'));
  assert.ok(result.entries.some((e) => e.path === 'workflows/release-flow-2.md'));
  assert.equal(result.harnessMismatches.length, 1);
  assert.equal(result.harnessMismatches[0].workflowId, 'release-flow-2');
});

test('includes collection name and description in merged WORKFLOW.md index and pipelines.json', () => {
  const wf1 = makeRecord('wf-1', 0, 'opencode', {
    title: 'Feature Delivery',
    slug: 'feature-delivery',
  });
  const wf2 = makeRecord('wf-2', 1, 'opencode', {
    title: 'Research Pipeline',
    slug: 'research-pipeline',
  });

  const result = buildMultiWorkflowExportManifest([wf1, wf2], {
    harness: 'opencode',
    collectionName: 'Backend Onboarding Pack',
    collectionDescription: 'Standard workflows for new backend engineers.',
  });

  const indexEntry = result.entries.find((e) => e.path === 'WORKFLOW.md')!;
  assert.ok(indexEntry.content.includes('name: "Backend Onboarding Pack"'));
  assert.ok(indexEntry.content.includes('description: "Standard workflows for new backend engineers."'));
  assert.ok(indexEntry.content.includes('# Backend Onboarding Pack'));
  assert.ok(indexEntry.content.includes('Standard workflows for new backend engineers.'));

  const pipelinesJson = JSON.parse(
    result.entries.find((e) => e.path === 'pipelines.json')!.content,
  );
  assert.deepEqual(pipelinesJson.collection, {
    name: 'Backend Onboarding Pack',
    description: 'Standard workflows for new backend engineers.',
  });
});

test('merges collection-level extra skills and MCP servers in multi-workflow and single-workflow bundles', () => {
  const wf1 = makeRecord('wf-1', 0, 'opencode', {
    title: 'Feature Delivery',
    slug: 'feature-delivery',
    mcpServerIds: ['mcp-github'],
  });
  const wf2 = makeRecord('wf-2', 1, 'opencode', {
    title: 'Research Pipeline',
    slug: 'research-pipeline',
    mcpServerIds: [],
  });

  const extraSkill = {
    id: 'skill-extra-runbook',
    kind: 'skill' as const,
    name: 'Incident Runbook',
    filename: 'incident-runbook.md',
    description: 'Team incident triage runbook',
    content: '---\nname: incident-runbook\ndescription: Team incident triage runbook\n---\n# Runbook\n',
    tags: ['ops'],
  };
  const extraMcp = {
    id: 'mcp-extra-mattermost',
    key: 'mattermost',
    name: 'Mattermost',
    description: 'Remote Mattermost MCP',
    opencodeJson: '{"type":"remote","url":"https://mm.internal/mcp"}',
    githubJson: '{"type":"http","url":"https://mm.internal/mcp"}',
  };
  const duplicateGithubMcp = {
    id: 'mcp-github',
    key: 'github',
    name: 'GitHub',
    description: 'Duplicate GitHub MCP',
    opencodeJson: '{"type":"remote","url":"https://api.githubcopilot.com/mcp/"}',
  };

  // Multi-workflow collection with Claude Code harness override
  const multi = buildMultiWorkflowExportManifest([wf1, wf2], {
    harness: 'claude-code',
    collectionName: 'Ops Bundle',
    extraDefinitions: [extraSkill],
    extraMcpServers: [extraMcp, duplicateGithubMcp],
  });

  assert.ok(
    multi.entries.some((e) => e.path === '.claude/skills/incident-runbook/SKILL.md'),
    'Expected extra skill emitted at Claude Code skill path',
  );
  const claudeMcp = multi.entries.find((e) => e.path === '.mcp.json');
  assert.ok(claudeMcp, 'Expected .mcp.json for Claude Code harness');
  const parsedClaudeMcp = JSON.parse(claudeMcp.content);
  assert.ok(parsedClaudeMcp.mcpServers.mattermost, 'Expected extra mattermost MCP server');
  assert.ok(parsedClaudeMcp.mcpServers.github, 'Expected workflow github MCP server');

  const pipelinesJson = JSON.parse(
    multi.entries.find((e) => e.path === 'pipelines.json')!.content,
  );
  assert.deepEqual(pipelinesJson.collection.extraSkillIds, ['skill-extra-runbook']);
  assert.deepEqual(pipelinesJson.collection.extraMcpServerIds, [
    'mcp-extra-mattermost',
    'mcp-github',
  ]);

  // Single-workflow collection also merges extra skills and extra MCP servers cleanly
  const single = buildMultiWorkflowExportManifest([wf1], {
    harness: 'opencode',
    collectionName: 'Solo Starter',
    extraDefinitions: [extraSkill],
    extraMcpServers: [extraMcp],
  });
  assert.equal(single.summary.workflowCount, 1);
  assert.ok(single.entries.some((e) => e.path === 'WORKFLOW.md'));
  assert.ok(
    single.entries.some((e) => e.path === '.opencode/skills/incident-runbook/SKILL.md'),
    'Expected extra skill in single-workflow collection bundle',
  );
  const ocJson = JSON.parse(single.entries.find((e) => e.path === 'opencode.json')!.content);
  assert.ok(ocJson.mcp.servers.mattermost);
  assert.ok(ocJson.mcp.servers.github);
});
