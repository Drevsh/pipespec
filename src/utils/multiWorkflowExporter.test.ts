import test from 'node:test';
import assert from 'node:assert/strict';
import { PIPELINE_PRESETS } from '../data/starterLibrary';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from './multiWorkflowExporter';
import type { SavedWorkflowRecord } from './workspaceStore';
import type { BinaryFileAsset } from '../types/pipeline';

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

test('workspace exports include direct files with zero, one, or multiple workflows without assigning them', () => {
  const file: BinaryFileAsset = {
    id: 'file-brief', name: 'Brief', filename: 'brief.pdf', description: 'Shared reference',
    mimeType: 'application/pdf', sizeBytes: 10, storagePath: 'files/brief.pdf',
    downloadUrl: 'https://example.com/brief.pdf', tags: [],
  };
  const first = makeRecord('wf-1', 0, 'opencode', { slug: 'first' });
  first.state.canvasAnnotations = {
    phaseFrames: [{
      id: 'phase-workspace',
      label: 'Build',
      stationIds: [first.state.stations[0].id],
    }],
    stickyNotes: [{ id: 'note-workspace', text: 'Design note', x: 40, y: 80 }],
  };
  const second = makeRecord('wf-2', 0, 'opencode', { slug: 'second' });
  const mcp = first.state.mcpServers![0];
  for (const records of [[], [first], [first, second]]) {
    const result = buildMultiWorkflowExportManifest(records, {
      harness: 'opencode', collectionName: 'Team workspace',
      extraBinaryFiles: [file, file], extraMcpServers: [mcp],
    });
    assert.equal(result.summary.workflowCount, records.length);
    assert.equal(result.entries.filter((entry) => entry.path.startsWith('.opencode/commands/')).length, records.length);
    assert.equal(result.summary.binaryFileCount, 1);
    assert.equal(result.entries.filter((entry) => entry.binaryFileId === file.id).length, 1);
    assert.match(result.entries.find((entry) => entry.path === 'WORKFLOW.md')!.content, /files\/brief\.pdf/);
    assert.ok(result.entries.some((entry) => entry.path === 'opencode.json'));
    const snapshot = JSON.parse(result.entries.find((entry) => entry.path === (records.length === 1 ? 'pipeline.json' : 'pipelines.json'))!.content);
    assert.equal(snapshot.workspace.name, 'Team workspace');
    assert.ok(snapshot.workspace.fileIds.includes(file.id));
    assert.equal(snapshot.binaryFiles[0].id, file.id);
    if (records.length === 1) {
      assert.deepEqual(snapshot.canvasAnnotations, first.state.canvasAnnotations);
    } else if (records.length > 1) {
      assert.deepEqual(snapshot.workflows[0].canvasAnnotations, first.state.canvasAnnotations);
    }
    assert.ok(!first.state.workflow.globalBinaryFileIds?.includes(file.id));
  }
  const restricted = buildMultiWorkflowExportManifest([], {
    collectionName: 'Air-gapped resources', harness: 'opencode', extraMcpServers: [mcp],
    networkPolicy: { enabled: true, destinations: [] },
  });
  assert.match(restricted.entries.find((entry) => entry.path === 'WORKFLOW.md')!.content, /No network calls are permitted/);
  assert.ok(JSON.parse(restricted.entries.find((entry) => entry.path === 'opencode.json')!.content).permissions.some((rule: { effect: string }) => rule.effect === 'deny'));
});

test('single selected workflow delegates cleanly to canonical WORKFLOW.md bundle', () => {
  const rec = makeRecord('wf-1', 0, 'opencode', {
    title: 'Delivery Flow',
    slug: 'delivery-flow',
  });
  const result = buildMultiWorkflowExportManifest([rec], { harness: 'opencode' });

  assert.equal(result.summary.workflowCount, 1);
  assert.equal(result.workflows[0].workflowId, 'delivery-flow');
  assert.equal(result.workflows[0].markdownPath, 'WORKFLOW.md');
  const command = result.entries.find((entry) => entry.path === '.opencode/commands/delivery-flow.md');
  assert.ok(command);
  assert.match(command.content, /Read `WORKFLOW\.md` from the project root/);
  assert.ok(result.entries.some((e) => e.path === 'WORKFLOW.md'));
  assert.ok(result.entries.some((e) => e.path === 'pipeline.json'));
  assert.equal(result.harnessMismatches.length, 0);
});

test('single workflow command and metadata use the same fallback ID', () => {
  const rec = makeRecord('record-id', 0, 'opencode');
  rec.state.workflow.slug = '';
  rec.state.workflow.title = '';
  const result = buildMultiWorkflowExportManifest([rec], { harness: 'opencode' });
  assert.equal(result.workflows[0].workflowId, 'untitled-ai-pipeline');
  assert.ok(result.entries.some((entry) => entry.path === '.opencode/commands/untitled-ai-pipeline.md'));
});

test('workspace global resources export separately without changing workflow assignments', () => {
    const first = makeRecord('wf-1', 0, 'opencode');
    const second = makeRecord('wf-2', 1, 'opencode');
    const agent = { ...first.state.definitions.find((definition) => definition.kind === 'agent')!, id: 'workspace-agent', name: 'Workspace agent', filename: 'workspace-agent.md', content: '---\nname: workspace-agent\n---\n# Workspace agent\nCoordinate shared tasks.' };
    const skill = { ...first.state.definitions.find((definition) => definition.kind === 'skill')!, id: 'workspace-skill', name: 'Workspace skill', filename: 'workspace-skill.md', content: '---\nname: workspace-skill\n---\n# Workspace skill\nValidate shared tasks.' };
    const server = { ...first.state.mcpServers![0], id: 'workspace-server', key: 'workspace-server', name: 'Workspace server' };
    const file: BinaryFileAsset = {
      id: 'workflow-file', name: 'Workflow reference', filename: 'workflow-only.pdf', description: '',
      mimeType: 'application/pdf', sizeBytes: 10, storagePath: 'files/workflow-only.pdf',
      downloadUrl: 'https://example.com/workflow-only.pdf', tags: [],
    };
    first.state.binaryFiles = [file];
    first.state.workflow.globalBinaryFileIds = [file.id];
    for (const records of [[], [first], [first, second]]) {
      const result = buildMultiWorkflowExportManifest(records, {
        harness: 'opencode', collectionName: 'Global configuration',
        extraDefinitions: [agent, skill], extraMcpServers: [server],
      });
      assert.equal(result.entries.filter((entry) => entry.category === 'agent' && entry.path.endsWith('/workspace-agent.md')).length, 1);
      assert.equal(result.entries.filter((entry) => entry.category === 'skill' && entry.content === skill.content).length, 1);
      const root = result.entries.find((entry) => entry.path === 'WORKFLOW.md')!.content;
      const globalSection = root.slice(root.indexOf('## Workspace Resources'));
      for (const name of ['Workspace agent', 'Workspace skill', 'Workspace server']) assert.ok(globalSection.includes(name));
      assert.doesNotMatch(globalSection, /workflow-only\.pdf/);
      if (records.length > 0) assert.ok(result.entries.some((entry) => entry.binaryFileId === file.id));
      const snapshot = JSON.parse(result.entries.find((entry) => entry.path === (records.length === 1 ? 'pipeline.json' : 'pipelines.json'))!.content);
      assert.deepEqual(snapshot.workspace.extraAgentIds, [agent.id]);
      assert.deepEqual(snapshot.workspace.extraSkillIds, [skill.id]);
      const exportedWorkflows = records.length === 1 ? [snapshot.workflow] : snapshot.workflows.map((record: { workflow: typeof first.state.workflow }) => record.workflow);
      for (let index = 0; index < exportedWorkflows.length; index += 1) {
        assert.deepEqual(exportedWorkflows[index].globalAgentIds, records[index].state.workflow.globalAgentIds);
        assert.deepEqual(exportedWorkflows[index].globalSkillIds, records[index].state.workflow.globalSkillIds);
        assert.deepEqual(exportedWorkflows[index].mcpServerIds, records[index].state.workflow.mcpServerIds);
      }
    }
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
  assert.deepEqual(
    snapshot.workflows.map((workflow: { workflow: { workflowPolicyIds: string[] } }) => workflow.workflow.workflowPolicyIds),
    [['workflow-strict-handoff', 'required-policy'], ['workflow-strict-handoff', 'required-policy']],
  );
  assert.match(entries.find((entry) => entry.path.endsWith('required.md'))!.content, /mandatory: true/);
});

test('duplicate workflow slugs produce separate recovery checkpoint paths', () => {
  const first = makeRecord('wf-1', 0, 'opencode', { slug: 'delivery' });
  const second = makeRecord('wf-2', 0, 'opencode', { slug: 'delivery' });
  first.state.stations[0].optional = true;
  const { entries } = buildMultiWorkflowExportManifest([first, second]);
  const index = entries.find((entry) => entry.path === 'WORKFLOW.md')!.content;
  assert.match(index, /## Execution & Recovery/);
  assert.match(index, /Request human approval/);
  const firstMd = entries.find((entry) => entry.path === 'workflows/delivery.md')!.content;
  const secondMd = entries.find((entry) => entry.path === 'workflows/delivery-2.md')!.content;
  assert.match(firstMd, /`\.pipespec\/runs\/delivery\.json`/);
  assert.match(secondMd, /`\.pipespec\/runs\/delivery-2\.json`/);
  assert.match(firstMd, /\*\*Execution:\*\* Optional/);
  assert.doesNotMatch(secondMd, /\*\*Execution:\*\* Optional/);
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
  for (const [harness, directory] of [
    ['opencode', '.opencode/commands'],
    ['claude-code', '.claude/commands'],
  ] as const) {
    for (const records of [[], [wf1], [wf1, wf2]]) {
      const bundle = buildMultiWorkflowExportManifest(records, { harness });
      assert.equal(bundle.entries.filter((entry) => entry.path.startsWith(`${directory}/`)).length, records.length);
      for (const workflow of bundle.workflows) {
        const command = bundle.entries.find((entry) => entry.path === `${directory}/${workflow.workflowId}.md`);
        assert.ok(command);
        assert.ok(command.content.includes('`WORKFLOW.md`'));
        assert.ok(command.content.includes(`\`${workflow.markdownPath}\``));
        assert.ok(command.content.includes('$ARGUMENTS'));
        assert.equal(command.sizeBytes, new TextEncoder().encode(command.content).length);
      }
    }
  }
  for (const records of [[], [wf1], [wf1, wf2]]) {
    const bundle = buildMultiWorkflowExportManifest(records, { harness: 'github-copilot' });
    const launchSkills = bundle.entries.filter(
      (entry) =>
        entry.category === 'skill' &&
        entry.path.startsWith('.github/skills/') &&
        entry.content.includes("Use the user's request as the workflow request."),
    );
    assert.equal(launchSkills.length, records.length);
    assert.equal(
      bundle.summary.skillCount,
      bundle.mergedDefinitions.filter((definition) => definition.kind === 'skill').length + records.length,
    );
    assert.equal(bundle.entries.filter((entry) => entry.path.startsWith('.github/commands/')).length, 0);
    for (const workflow of bundle.workflows) {
      const skill = launchSkills.find(
        (entry) => entry.path === `.github/skills/${workflow.workflowId}/SKILL.md`,
      );
      assert.ok(skill);
      assert.match(skill.content, new RegExp(`name: ${workflow.workflowId}\\n`));
      assert.ok(skill.content.includes(`\`${workflow.markdownPath}\``));
      assert.ok(skill.content.includes(
        workflow.markdownPath === 'WORKFLOW.md'
          ? 'follow the workflow described there'
          : 'Follow the workflow described',
      ));
      assert.equal(skill.sizeBytes, new TextEncoder().encode(skill.content).length);
    }
  }
  assert.ok(!buildMultiWorkflowExportManifest([wf1, wf2], { harness: 'generic' }).entries
    .some((entry) => /\/commands\//.test(entry.path)));
  assert.equal(result.harnessMismatches.length, 1);
  assert.equal(result.harnessMismatches[0].workflowId, 'release-flow-2');
});

test('Copilot workflow-launch skills avoid collisions with shared skills', () => {
  const first = makeRecord('wf-1', 0, 'opencode', { slug: 'shared-skill' });
  const second = makeRecord('wf-2', 1, 'opencode', { slug: 'another-flow' });
  const sharedSkill = {
    id: 'shared-skill-definition',
    kind: 'skill' as const,
    name: 'Existing shared skill',
    filename: 'existing-shared-skill.md',
    description: 'Existing skill with a colliding name.',
    tags: [],
    content: '---\nname: shared-skill\ndescription: Existing shared skill\n---\n# Existing skill\n',
  };

  const result = buildMultiWorkflowExportManifest([first, second], {
    harness: 'github-copilot',
    extraDefinitions: [sharedSkill],
  });
  const launchSkills = result.entries.filter(
    (entry) =>
      entry.category === 'skill' &&
      entry.content.includes("Use the user's request as the workflow request."),
  );
  const collided = launchSkills.find(
    (entry) => entry.path === '.github/skills/shared-skill-2/SKILL.md',
  );

  assert.equal(launchSkills.length, 2);
  assert.ok(collided);
  assert.match(collided.content, /^---\nname: shared-skill-2\n/);
  assert.ok(collided.content.includes('`workflows/shared-skill.md`'));
  assert.equal(result.summary.skillCount, result.mergedDefinitions.filter((definition) => definition.kind === 'skill').length + 2);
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
