import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoLayoutStations,
  buildExportManifest,
  computeTopologicalStages,
  generateWorkflowMarkdown,
} from './workflowGenerator';
import { createInitialPipelineState, PIPELINE_PRESETS } from '../data/starterLibrary';
import { parseFrontmatter } from './markdownParser';
import type { CanvasStation, PipelineEdge } from '../types/pipeline';

test('computeTopologicalStages orders linear and parallel diamond pipelines accurately', () => {
  const preset = PIPELINE_PRESETS[1].build();
  const topo = computeTopologicalStages(preset.stations, preset.edges);

  assert.equal(topo.hasCycle, false);
  assert.equal(topo.disconnectedIds.length, 0);
  assert.equal(topo.stages.length, 4);
  assert.equal(topo.stages[0].length, 2); // Source Discovery & Requirements Intake in parallel
  assert.equal(topo.stages[1][0].label, 'Architecture Design');
  assert.equal(topo.stages[2][0].label, 'Implementation');
  assert.equal(topo.stages[3][0].label, 'Release Packaging');
});

test('computeTopologicalStages detects cycles and disconnected stations', () => {
  const stations: CanvasStation[] = [
    { id: 'a', definitionId: 'd1', label: 'A', x: 0, y: 0, agentIds: [], skillIds: [] },
    { id: 'b', definitionId: 'd2', label: 'B', x: 100, y: 0, agentIds: [], skillIds: [] },
    { id: 'c', definitionId: 'd3', label: 'Isolated', x: 200, y: 0, agentIds: [], skillIds: [] },
  ];
  const edges: PipelineEdge[] = [
    { id: 'e1', sourceId: 'a', targetId: 'b' },
    { id: 'e2', sourceId: 'b', targetId: 'a' },
  ];

  const topo = computeTopologicalStages(stations, edges);
  assert.equal(topo.hasCycle, true);
  assert.deepEqual(topo.cycleStationIds.sort(), ['a', 'b']);
  assert.deepEqual(topo.disconnectedIds, ['c']);
});

test('generateWorkflowMarkdown emits frontmatter, mermaid topology, global assignments, and station references', () => {
  const state = createInitialPipelineState();
  const md = generateWorkflowMarkdown(state);

  assert.ok(md.includes('name: "Feature Delivery Pipeline"'));
  assert.ok(md.includes('global_agents:\n  - agents/pipeline-orchestrator.md'));
  assert.ok(md.includes('global_skills:\n  - skills/git-diff-hygiene.md'));
  assert.ok(md.includes('```mermaid\nflowchart LR'));
  assert.ok(md.includes('st_intake -->|"spec.md approved"| st_arch'));
  assert.ok(md.includes('`stations/requirements-intake.md`'));
  assert.ok(md.includes('`skills/unit-test-verification.md`'));
  assert.ok(md.includes('## Agent Execution Protocol'));

  const ghState = createInitialPipelineState('github-claude');
  const ghMd = generateWorkflowMarkdown(ghState);
  assert.ok(ghMd.includes('`skills/security-checklist.md`'));
  assert.ok(ghMd.includes('global_agents:\n  - agents/claude-orchestrator.md'));
});

test('generateWorkflowMarkdown supports inlineDefinitions mode', () => {
  const state = createInitialPipelineState();
  state.workflow.inlineDefinitions = true;
  const md = generateWorkflowMarkdown(state);

  assert.ok(md.includes('<summary>Inline Station Definition (stations/requirements-intake.md)</summary>'));
  assert.ok(md.includes('## Inlined Agent, Skill & Workflow Definitions'));
});

test('optional station guidance and recoverable checkpoints appear in every harness export', () => {
  const state = createInitialPipelineState();
  state.stations[0].optional = true;
  state.stations[1].optional = false;
  for (const harness of ['generic', 'opencode', 'claude-code', 'github-copilot'] as const) {
    const markdown = generateWorkflowMarkdown(state, { harness });
    assert.match(markdown, /Requirements Intake\*\* \(optional\)/);
    assert.match(markdown, /\*\*Execution:\*\* Optional; may be skipped only when not applicable/);
    assert.match(markdown, /\*\*Execution:\*\* Required when reached/);
    assert.match(markdown, /A failed station.*must not be relabeled as skipped/);
    assert.match(markdown, /never fabricate outputs or assume an on-pass edge passed/);
    assert.match(markdown, /request human approval with the failure/);
    assert.match(markdown, /Update the file before invoking tools/);
    assert.match(markdown, /Serialize updates from parallel agents/);
    assert.match(markdown, /Do not blindly replay completed work or non-idempotent operations/);
    const jsonBlock = markdown.match(/```json\n([\s\S]*?)\n```/);
    assert.ok(jsonBlock);
    const checkpoint = JSON.parse(jsonBlock[1]);
    assert.equal(checkpoint.workflow_id, state.workflow.slug);
    assert.deepEqual(checkpoint.current_station_ids, []);
    assert.deepEqual(Object.keys(checkpoint.stations).sort(), state.stations.map((station) => station.id).sort());
    assert.equal(checkpoint.stations[state.stations[0].id].status, 'pending');
    const entries = buildExportManifest(state, { harness });
    assert.equal(entries.find((entry) => entry.path === 'WORKFLOW.md')?.content, markdown);
    assert.ok(!entries.some((entry) => entry.path.startsWith('.pipespec/runs/')));
  }
});

test('air-gapped policy is present in previews and every export harness', () => {
  const state = createInitialPipelineState();
  state.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'api.internal', port: 443, protocol: 'https', path: '/jobs', operations: ['GET'] }],
  };
  for (const harness of ['generic', 'opencode', 'claude-code', 'github-copilot'] as const) {
    const markdown = generateWorkflowMarkdown(state, { harness });
    assert.match(markdown, /Do not use a browser/);
    assert.match(markdown, /api\.internal:443/);
    assert.match(markdown, /path `\/jobs`; operations: GET/);
    const entry = buildExportManifest(state, { harness }).find((item) => item.path === 'WORKFLOW.md');
    assert.equal(entry?.content, markdown);
  }
  state.workflow.networkPolicy.destinations = [];
  assert.match(generateWorkflowMarkdown(state), /No network calls are permitted/);
  state.workflow.networkPolicy.enabled = false;
  assert.doesNotMatch(generateWorkflowMarkdown(state), /## Air-gapped network policy/);
});

test('buildExportManifest includes WORKFLOW.md, referenced markdowns, and pipeline.json without unused files by default', () => {
  const state = createInitialPipelineState();
  const manifest = buildExportManifest(state, {
    includeUnusedLibrary: false,
    includePipelineJson: true,
  });

  const paths = manifest.map((entry) => entry.path);
  assert.ok(paths.includes('WORKFLOW.md'));
  assert.ok(paths.includes('pipeline.json'));
  assert.ok(paths.includes('stations/requirements-intake.md'));
  assert.ok(paths.includes('agents/pipeline-orchestrator.md'));
  assert.ok(paths.includes('skills/git-diff-hygiene.md'));
  assert.ok(!paths.includes('stations/release-packaging.md')); // unused in preset 0

  const fullManifest = buildExportManifest(state, {
    includeUnusedLibrary: true,
    includePipelineJson: false,
  });
  const fullPaths = fullManifest.map((entry) => entry.path);
  assert.ok(fullPaths.includes('stations/release-packaging.md'));
  assert.ok(!fullPaths.includes('pipeline.json'));
});

test('single-workflow bundles use a Copilot skill and preserve other harness commands', () => {
  const state = createInitialPipelineState('opencode');
  state.workflow.slug = 'feature-delivery-pipeline';
  for (const [harness, directory] of [
    ['opencode', '.opencode/commands'],
    ['claude-code', '.claude/commands'],
  ] as const) {
    const entries = buildExportManifest(state, { harness });
    const command = entries.find((entry) => entry.path === `${directory}/feature-delivery-pipeline.md`);
    assert.ok(command);
    assert.match(command.content, /^---\ndescription: "Run the feature-delivery-pipeline workflow"\n---\n/);
    assert.match(command.content, /Read `WORKFLOW\.md` from the project root/);
    assert.match(command.content, /approval gates.*recovery protocol/);
    assert.match(command.content, /\$ARGUMENTS/);
    assert.equal(command.sizeBytes, new TextEncoder().encode(command.content).length);
    assert.equal(entries.filter((entry) => /\/commands\//.test(entry.path)).length, 1);
  }

  const copilotEntries = buildExportManifest(state, { harness: 'github-copilot' });
  const copilotSkill = copilotEntries.find(
    (entry) => entry.path === '.github/skills/feature-delivery-pipeline/SKILL.md',
  );
  assert.ok(copilotSkill);
  assert.equal(copilotSkill.category, 'skill');
  assert.match(copilotSkill.content, /^---\nname: feature-delivery-pipeline\ndescription: "Run the feature-delivery-pipeline PipeSpec workflow\."\n---\n/);
  assert.match(copilotSkill.content, /Read `WORKFLOW\.md` from the project root/);
  assert.match(copilotSkill.content, /Use the user's request as the workflow request/);
  assert.equal(copilotSkill.sizeBytes, new TextEncoder().encode(copilotSkill.content).length);
  assert.equal(copilotEntries.filter((entry) => entry.path.startsWith('.github/commands/')).length, 0);

  assert.ok(!buildExportManifest(state, { harness: 'generic' }).some((entry) => /\/commands\//.test(entry.path)));
});

test('Copilot workflow skill paths avoid collisions with assigned skills', () => {
  const state = createInitialPipelineState('opencode');
  state.workflow.slug = 'feature-delivery-pipeline';
  state.definitions.push({
    id: 'existing-workflow-skill',
    kind: 'skill',
    name: 'Existing workflow skill',
    filename: 'existing-workflow-skill.md',
    description: 'Existing skill with a colliding name.',
    tags: [],
    content: '---\nname: feature-delivery-pipeline\ndescription: Existing workflow skill\n---\n# Existing skill\n',
  });
  state.workflow.globalSkillIds = [...(state.workflow.globalSkillIds || []), 'existing-workflow-skill'];

  const skill = buildExportManifest(state, { harness: 'github-copilot' }).find(
    (entry) => entry.path === '.github/skills/feature-delivery-pipeline-2/SKILL.md',
  );

  assert.ok(skill);
  assert.match(skill.content, /^---\nname: feature-delivery-pipeline-2\n/);
  assert.match(skill.content, /Read `WORKFLOW\.md` from the project root/);
});

test('GitHub starter orchestrator exports the agent delegation tool', () => {
  const state = createInitialPipelineState('github-claude');
  const manifest = buildExportManifest(state, { harness: 'github-copilot' });
  const orchestrator = manifest.find((entry) => entry.path === '.github/agents/claude-orchestrator.agent.md');
  assert.ok(orchestrator);
  const tools = parseFrontmatter(orchestrator.content).meta.tools;
  assert.ok(Array.isArray(tools) && tools.includes('agent'));
});

test('autoLayoutStations arranges stages strictly left to right without overlap', () => {
  const preset = PIPELINE_PRESETS[0].build();
  const scrambled = preset.stations.map((s) => ({ ...s, x: 10, y: 10 }));
  const laidOut = autoLayoutStations(scrambled, preset.edges);
  const byId = new Map(laidOut.map((s) => [s.id, s]));

  assert.ok(byId.get('st-intake')!.x < byId.get('st-arch')!.x);
  assert.ok(byId.get('st-arch')!.x < byId.get('st-impl')!.x);
  assert.ok(byId.get('st-impl')!.x < byId.get('st-qa')!.x);
  for (const st of laidOut) {
    assert.equal(st.x % 24, 0);
    assert.equal(st.y % 24, 0);
  }
});

test('auto layout leaves room for widened stations in the previous stage', () => {
  const preset = PIPELINE_PRESETS[0].build();
  const stations = preset.stations.map((station) =>
    station.id === 'st-intake' ? { ...station, width: 720 } : station,
  );
  const laidOut = autoLayoutStations(stations, preset.edges);
  const first = laidOut.find((station) => station.id === 'st-intake')!;
  const next = laidOut.find((station) => station.id === 'st-arch')!;
  assert.ok(next.x >= first.x + 720 + 196);
  assert.equal(next.x % 24, 0);
});

test('generateWorkflowMarkdown emits variables table, resolves placeholders on demand, and compiles gates and retry loops', () => {
  const state = createInitialPipelineState('opencode');
  state.edges.push({
    id: 'edge-retry-qa',
    sourceId: 'st-qa',
    targetId: 'st-impl',
    conditionType: 'retry',
    maxRetries: 3,
    label: 'fix failing checks',
  });

  const templateMd = generateWorkflowMarkdown(state, { resolveVariables: false });
  assert.ok(templateMd.includes('## Workflow Variables'));
  assert.ok(templateMd.includes('`{{target_branch}}`'));
  assert.ok(templateMd.includes('`{{test_cmd}}`'));
  assert.ok(templateMd.includes('st_qa -.->|"Retry (max 3x) · fix failing checks"| st_impl'));
  assert.ok(templateMd.includes('### Approval Gates & Branch Policies'));
  assert.ok(templateMd.includes('Requires explicit human approval before proceeding'));
  assert.ok(templateMd.includes('maximum 3 attempts'));

  const resolvedMd = generateWorkflowMarkdown(state, { resolveVariables: true });
  assert.ok(resolvedMd.includes('targeting main.'));
  assert.ok(resolvedMd.includes('Run typecheck and `npm test` before handoff.'));
});

test('generateWorkflowMarkdown and buildExportManifest include global and station binary files with descriptions', () => {
  const state = createInitialPipelineState('opencode');
  state.binaryFiles = [
    {
      id: 'file-arch-pdf',
      name: 'System Architecture PDF',
      filename: 'architecture.pdf',
      description: 'Contains core microservice boundaries and API contracts.',
      mimeType: 'application/pdf',
      sizeBytes: 2_097_152,
      storagePath: 'public_files/uid1/file-arch-pdf/architecture.pdf',
      downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/architecture.pdf',
      tags: ['architecture'],
    },
    {
      id: 'file-wireframe',
      name: 'Checkout Wireframe',
      filename: 'checkout.png',
      description: '',
      mimeType: 'image/png',
      sizeBytes: 51_200,
      storagePath: 'public_files/uid1/file-wireframe/checkout.png',
      downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/checkout.png',
      tags: ['ui'],
    },
    {
      id: 'file-unused',
      name: 'Unused Sample',
      filename: 'unused.zip',
      description: 'Not assigned anywhere',
      mimeType: 'application/zip',
      sizeBytes: 1024,
      storagePath: 'public_files/uid1/file-unused/unused.zip',
      downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/unused.zip',
      tags: [],
    },
  ];
  state.workflow.globalBinaryFileIds = ['file-arch-pdf'];
  state.stations[0].binaryFileIds = ['file-wireframe'];

  const md = generateWorkflowMarkdown(state);
  assert.ok(md.includes('global_files:\n  - files/architecture.pdf'));
  assert.ok(md.includes('### Attached Files'));
  assert.ok(
    md.includes(
      '- **System Architecture PDF** (`files/architecture.pdf`, `application/pdf`, 2.00 MB) — Contains core microservice boundaries and API contracts.',
    ),
  );
  assert.ok(md.includes('- **Attached Files:**'));
  assert.ok(md.includes('- **Checkout Wireframe** (`files/checkout.png`, `image/png`, 50.0 KB)'));
  assert.ok(!md.includes('unused.zip'));
  assert.ok(md.includes('Check the path, file type, and description of any **Attached Files**'));

  const manifest = buildExportManifest(state, { includeUnusedLibrary: false });
  const binaryEntries = manifest.filter((e) => e.isBinary);
  assert.deepEqual(
    binaryEntries.map((e) => e.path),
    ['files/architecture.pdf', 'files/checkout.png'],
  );
  assert.equal(binaryEntries[0].category, 'asset');
  assert.equal(binaryEntries[0].binaryFileId, 'file-arch-pdf');

  const fullManifest = buildExportManifest(state, { includeUnusedLibrary: true });
  assert.ok(fullManifest.some((e) => e.path === 'files/unused.zip' && e.isBinary));
});


