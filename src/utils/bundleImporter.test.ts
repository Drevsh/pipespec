import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { createInitialPipelineState } from '../data/starterLibrary';
import { buildExportManifest } from './workflowGenerator';
import {
  analyzeImportedFiles,
  buildPipelineStateFromImport,
  mergeImportedDefinitions,
  parsePastedImportContent,
  stripCommonRootFolder,
} from './bundleImporter';
import { createInitialWorkspace, parseWorkspaceBackup, serializeWorkspaceBackup } from './workspaceStore';
import { getWorkflowPolicyIds } from './workflowPolicies';

test('editable pipeline exports round-trip canvas annotations without adding them to execution Markdown', () => {
  const state = createInitialPipelineState();
  state.canvasAnnotations = {
    phaseFrames: [{
      id: 'phase-build',
      label: 'Build phase',
      stationIds: [state.stations[0].id],
    }],
    stickyNotes: [{
      id: 'note-design',
      text: 'Design-only marker',
      x: 420,
      y: 180,
    }],
  };
  const entries = buildExportManifest(state);
  const snapshot = JSON.parse(entries.find((entry) => entry.path === 'pipeline.json')!.content);
  assert.deepEqual(snapshot.canvasAnnotations, state.canvasAnnotations);
  assert.ok(entries.filter((entry) => entry.path.endsWith('.md')).every(
    (entry) => !entry.content.includes('Design-only marker'),
  ));

  const bundle = analyzeImportedFiles(
    entries.map(({ path, content }) => ({ path, content })),
    'annotations.zip',
  );
  const restored = buildPipelineStateFromImport(bundle, []);
  assert.deepEqual(restored.canvasAnnotations, state.canvasAnnotations);
});

test('multiple and mandatory policies survive bundle import and export', () => {
  const state = createInitialPipelineState();
  const legacy = state.definitions.find((def) => def.id === 'workflow-strict-handoff')!;
  const mandatory = { ...legacy, id: 'required-policy', name: 'Required policy', filename: 'required.md', mandatory: true };
  const optional = { ...legacy, id: 'optional-policy', name: 'Optional policy', filename: 'optional.md' };
  state.definitions = [...state.definitions, mandatory, optional];
  state.workflow.workflowPolicyIds = [legacy.id, optional.id];
  const entries = buildExportManifest(state);
  const snapshot = JSON.parse(entries.find((entry) => entry.path === 'pipeline.json')!.content);
  assert.deepEqual(snapshot.workflow.workflowPolicyIds, [legacy.id, optional.id, mandatory.id]);
  const md = entries.find((entry) => entry.path.endsWith('required.md'))!;
  assert.match(md.content, /mandatory: true/);
  assert.match(entries.find((entry) => entry.path === 'WORKFLOW.md')!.content, /Required policy/);
  const bundle = analyzeImportedFiles(entries.map(({ path, content }) => ({ path, content })), 'bundle.zip');
  const localMandatory = { ...legacy, id: 'local-required', filename: 'local.md', mandatory: true };
  const restored = buildPipelineStateFromImport(bundle, [localMandatory]);
  assert.deepEqual(getWorkflowPolicyIds(restored.workflow, restored.definitions), [legacy.id, optional.id, mandatory.id, localMandatory.id]);
  assert.equal(restored.definitions.find((def) => def.id === mandatory.id)?.mandatory, true);

  const markdownOnly = analyzeImportedFiles([{ path: 'workflows/required.md', content: md.content }], 'policies.zip');
  assert.equal(markdownOnly.definitions[0].mandatory, true);
  const withoutSnapshot = analyzeImportedFiles(
    entries.filter((entry) => entry.path !== 'pipeline.json').map(({ path, content }) => ({ path, content })),
    'bundle.zip',
  );
  const restoredMarkdown = buildPipelineStateFromImport(withoutSnapshot, []);
  const filenames = restoredMarkdown.workflow.workflowPolicyIds!.map((id) =>
    restoredMarkdown.definitions.find((def) => def.id === id)?.filename,
  );
  assert.deepEqual(filenames, [legacy.filename, optional.filename, mandatory.filename]);
});

test('legacy policy assignment migrates and mandatory policies cannot be lost to an imported collision', () => {
  const state = createInitialPipelineState();
  const policy = { ...state.definitions.find((def) => def.id === 'workflow-strict-handoff')!, mandatory: true };
  state.definitions = [policy];
  state.workflow.workflowPolicyIds = undefined;
  assert.deepEqual(getWorkflowPolicyIds(state.workflow, state.definitions), [policy.id]);
  const workspace = createInitialWorkspace(state);
  const restored = parseWorkspaceBackup(serializeWorkspaceBackup(workspace));
  assert.ok('workspace' in restored);
  assert.deepEqual(restored.workspace.workflows[0].state.workflow.workflowPolicyIds, [policy.id]);
  assert.equal(mergeImportedDefinitions([policy], [{ ...policy, mandatory: false }])[0].mandatory, true);
});

test('import remaps policy assignments when a local definition has the same filename', () => {
  const state = createInitialPipelineState();
  const policy = { ...state.definitions.find((def) => def.kind === 'workflow')!, id: 'imported-policy' };
  state.definitions = [policy];
  state.workflow.workflowPolicyIds = [policy.id];
  const entries = buildExportManifest(state);
  const bundle = analyzeImportedFiles(entries.map(({ path, content }) => ({ path, content })), 'bundle.zip');
  const restored = buildPipelineStateFromImport(bundle, [{ ...policy, id: 'local-policy' }]);
  assert.deepEqual(restored.workflow.workflowPolicyIds, ['local-policy']);
  assert.equal(restored.workflow.workflowTemplateId, 'local-policy');
});

test('policies with colliding filenames retain distinct export paths and assignments', () => {
  const state = createInitialPipelineState();
  const base = state.definitions.find((def) => def.kind === 'workflow')!;
  const first = { ...base, id: 'policy-one', filename: 'same.md' };
  const second = { ...base, id: 'policy-two', filename: 'same.md' };
  state.definitions = [first, second];
  state.workflow.workflowPolicyIds = [first.id, second.id];
  const entries = buildExportManifest(state);
  const snapshot = JSON.parse(entries.find((entry) => entry.path === 'pipeline.json')!.content);
  const paths = snapshot.definitions.map((def: { path: string }) => def.path);
  assert.equal(new Set(paths).size, 2);
  const markdown = entries.find((entry) => entry.path === 'WORKFLOW.md')!.content;
  for (const path of paths) assert.ok(markdown.includes(path));
  const bundle = analyzeImportedFiles(entries.map(({ path, content }) => ({ path, content })), 'bundle.zip');
  const restored = buildPipelineStateFromImport(bundle, []);
  assert.deepEqual(restored.workflow.workflowPolicyIds, [first.id, second.id]);
  assert.ok(restored.definitions.some((def) => def.id === first.id));
  assert.ok(restored.definitions.some((def) => def.id === second.id));
});

test('stripCommonRootFolder strips repository archive root while keeping harness folders intact', () => {
  assert.deepEqual(
    stripCommonRootFolder([
      'my-repo-main/.opencode/agents/reviewer.md',
      'my-repo-main/.opencode/skills/lint/SKILL.md',
    ]),
    ['.opencode/agents/reviewer.md', '.opencode/skills/lint/SKILL.md'],
  );

  assert.deepEqual(
    stripCommonRootFolder([
      '.claude/agents/reviewer.md',
      '.claude/skills/audit/SKILL.md',
    ]),
    ['.claude/agents/reviewer.md', '.claude/skills/audit/SKILL.md'],
  );
});

test('Claude and GitHub command files are not imported as definitions', () => {
  const starter = createInitialPipelineState('github-claude');
  for (const [harness, directory] of [
    ['claude-code', '.claude/commands'],
    ['github-copilot', '.github/commands'],
  ] as const) {
    const files = buildExportManifest(starter, { harness }).map(({ path, content }) => ({ path, content }));
    assert.ok(files.some((file) => file.path.startsWith(`${directory}/`)));
    for (const includeSnapshot of [true, false]) {
      const input = files.filter((file) => includeSnapshot || file.path !== 'pipeline.json');
      const imported = analyzeImportedFiles(input, 'bundle.zip');
      const withoutCommands = analyzeImportedFiles(
        input.filter((file) => !file.path.startsWith(`${directory}/`)),
        'bundle.zip',
      );
      const definitions = (bundle: typeof imported) =>
        bundle.definitions.map(({ kind, filename, content }) => ({ kind, filename, content }));
      assert.deepEqual(definitions(imported), definitions(withoutCommands));
    }
  }
});

test('analyzeImportedFiles round-trips a full exported PipeSpec zip bundle faithfully', async () => {
  const starter = createInitialPipelineState('opencode');
  starter.stations[0].optional = true;
  starter.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'api.internal', port: 443, protocol: 'https', path: '/jobs', operations: ['GET'] }],
  };
  const manifest = buildExportManifest(starter, {
    harness: 'opencode',
    includePipelineJson: true,
    includeUnusedLibrary: false,
  });

  // Simulate writing and reading back through JSZip
  const zip = new JSZip();
  for (const entry of manifest) {
    zip.file(entry.path, entry.content);
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const loaded = await JSZip.loadAsync(bytes);
  assert.ok(loaded.file('.opencode/commands/feature-delivery-pipeline.md'));

  const rawFiles: { path: string; content: string }[] = [];
  for (const entry of Object.values(loaded.files)) {
    if (entry.dir) continue;
    rawFiles.push({ path: entry.name, content: await entry.async('string') });
  }

  const bundle = analyzeImportedFiles(rawFiles, 'feature-delivery-opencode.zip');
  const withoutCommands = analyzeImportedFiles(
    rawFiles.filter((file) => !file.path.startsWith('.opencode/commands/')),
    'feature-delivery-opencode.zip',
  );
  assert.deepEqual(bundle.definitions, withoutCommands.definitions);
  const markdownFiles = rawFiles.filter((file) => file.path !== 'pipeline.json');
  const markdownImport = analyzeImportedFiles(markdownFiles, 'feature-delivery-opencode.zip');
  const markdownWithoutCommands = analyzeImportedFiles(
    markdownFiles.filter((file) => !file.path.startsWith('.opencode/commands/')),
    'feature-delivery-opencode.zip',
  );
  assert.deepEqual(
    markdownImport.definitions.map(({ kind, filename, content }) => ({ kind, filename, content })),
    markdownWithoutCommands.definitions.map(({ kind, filename, content }) => ({ kind, filename, content })),
  );
  assert.equal(bundle.sourceKind, 'pipespec-bundle');
  assert.equal(bundle.detectedHarness, 'opencode');
  assert.equal(bundle.stations?.length, starter.stations.length);
  assert.equal(bundle.edges?.length, starter.edges.length);
  assert.ok(bundle.definitions.length >= 6);

  const rebuilt = buildPipelineStateFromImport(bundle, []);
  assert.equal(rebuilt.workflow.title, starter.workflow.title);
  assert.equal(rebuilt.workflow.variables?.length, starter.workflow.variables?.length);
  assert.deepEqual(rebuilt.workflow.networkPolicy, starter.workflow.networkPolicy);
  assert.equal(rebuilt.stations[0].optional, true);
  assert.equal(rebuilt.edges.find((e) => e.id === 'edge-2')?.requiresApproval, true);
});

test('optional stations survive Markdown-only exports and workspace backups', () => {
  const state = createInitialPipelineState();
  state.stations[0].optional = true;
  const entries = buildExportManifest(state, { includePipelineJson: false });
  const restored = buildPipelineStateFromImport(analyzeImportedFiles(entries, 'workflow.zip'), []);
  assert.equal(restored.stations.find((station) => station.label === state.stations[0].label)?.optional, true);
  assert.ok(restored.stations.filter((station) => station.label !== state.stations[0].label).every((station) => !station.optional));
  const backup = parseWorkspaceBackup(serializeWorkspaceBackup(createInitialWorkspace(state)));
  assert.ok(!('error' in backup));
  assert.equal(backup.workspace.workflows[0].state.stations[0].optional, true);
});

test('multi-workflow snapshots cannot be silently imported as a single workflow', () => {
  assert.throws(
    () => analyzeImportedFiles([{ path: 'pipelines.json', content: '{"workflows":[]}' }], 'bundle.zip'),
    /Multi-workflow.*not supported/,
  );
  assert.throws(
    () => analyzeImportedFiles([{ path: 'WORKFLOW.md', content: '---\ntype: workflow-index\n---\n' }], 'bundle.zip'),
    /Multi-workflow.*not supported/,
  );
});

test('workspace backups preserve network policies and reject invalid ones', () => {
  const state = createInitialPipelineState();
  state.workflow.networkPolicy = { enabled: true, destinations: [] };
  const backup = serializeWorkspaceBackup(createInitialWorkspace(state));
  const restored = parseWorkspaceBackup(backup);
  assert.ok('workspace' in restored);
  assert.deepEqual(restored.workspace.workflows[0].state.workflow.networkPolicy, state.workflow.networkPolicy);
  const invalid = JSON.parse(backup);
  invalid.workflows[0].workflow.networkPolicy.enabled = 'yes';
  const rejected = parseWorkspaceBackup(JSON.stringify(invalid));
  assert.ok('error' in rejected);
  assert.match(rejected.error, /Invalid network policy/);
});

test('invalid network policy in an imported pipeline is rejected', () => {
  const state = createInitialPipelineState();
  const snapshot = {
    workflow: { ...state.workflow, networkPolicy: { enabled: true, destinations: [{ host: '*' }] } },
    stations: state.stations,
    edges: state.edges,
  };
  assert.throws(() => analyzeImportedFiles([
    { path: 'pipeline.json', content: JSON.stringify(snapshot) },
    { path: 'WORKFLOW.md', content: '# Workflow' },
  ], 'bundle.zip'), /Invalid network destination/);
});

test('Markdown-only imports warn that network settings cannot be restored', () => {
  const bundle = analyzeImportedFiles([{
    path: 'WORKFLOW.md',
    content: '# Workflow\n\n## Air-gapped network policy\n\nNo network calls are permitted.\n',
  }], 'WORKFLOW.md');
  assert.ok(bundle.warnings.some((warning) => warning.includes('cannot be restored')));
});

test('analyzeImportedFiles classifies .claude / .github repository folder without pipeline.json', () => {
  const bundle = analyzeImportedFiles(
    [
      {
        path: 'demo-repo/.claude/agents/security-reviewer.md',
        content: `---\nname: security-reviewer\ndescription: Audits auth and input validation\ntools: Read, Grep\n---\n\n# Security Reviewer\n\nAudit pull requests.\n`,
      },
      {
        path: 'demo-repo/.claude/skills/owasp-audit/SKILL.md',
        content: `---\nname: owasp-audit\ndescription: Checks OWASP top 10 issues\n---\n\n# OWASP Audit\n\nRun checks.\n`,
      },
    ],
    'demo-repo.zip',
  );

  assert.equal(bundle.sourceKind, 'harness-repo');
  assert.equal(bundle.detectedHarness, 'github-claude');
  assert.equal(bundle.definitions.length, 2);

  const agent = bundle.definitions.find((d) => d.kind === 'agent');
  const skill = bundle.definitions.find((d) => d.kind === 'skill');
  assert.ok(agent);
  assert.ok(skill);
  assert.equal(skill.filename, 'owasp-audit.md');
});

test('analyzeImportedFiles parses standalone WORKFLOW.md with variables and mermaid topology', () => {
  const wfMd = `---
name: "Release Gate Flow"
target_harness: opencode
variables:
  release_env: "prod"
---

# Release Gate Flow

Automated verification before production release.

## Workflow Variables

| Variable | Default Value | Description |
| --- | --- | --- |
| \`{{release_env}}\` | \`prod\` | Target environment |

\`\`\`mermaid
flowchart LR
  s1["Build"]
  s2["Verify"]
  s1 -->|"artifact ready"| s2
  s2 -.->|"retry fix"| s1
\`\`\`
`;

  const bundle = analyzeImportedFiles([{ path: 'WORKFLOW.md', content: wfMd }], 'WORKFLOW.md');
  assert.equal(bundle.sourceKind, 'workflow-markdown');
  assert.equal(bundle.detectedHarness, 'opencode');
  assert.equal(bundle.workflow?.title, 'Release Gate Flow');
  assert.equal(bundle.workflow?.variables?.[0]?.key, 'release_env');
  assert.equal(bundle.workflow?.variables?.[0]?.description, 'Target environment');
  assert.equal(bundle.stations?.length, 2);
  assert.equal(bundle.edges?.length, 2);
  assert.equal(bundle.edges?.[1]?.conditionType, 'retry');
});

test('analyzeImportedFiles detects workspace backup JSON and mergeImportedDefinitions deduplicates', () => {
  const ws = createInitialWorkspace(createInitialPipelineState('opencode'));
  const backupJson = serializeWorkspaceBackup(ws);

  const parsed = analyzeImportedFiles(
    [{ path: 'pipespec-workspace-backup.json', content: backupJson }],
    'pipespec-workspace-backup.json',
  );
  assert.equal(parsed.sourceKind, 'workspace-backup');
  assert.equal(parsed.workspaceBackup?.workflows.length, 1);

  const existing = ws.workflows[0].state.definitions;
  const merged = mergeImportedDefinitions(existing, [existing[0]]);
  assert.equal(merged.length, existing.length);
});

test('parsePastedImportContent handles inline unquoted Mermaid workflow and pasted JSON backup', () => {
  const pastedWf = `---
name: "Mobile Paste Pipeline"
target_harness: claude
---

# Mobile Paste Pipeline

\`\`\`mermaid
flowchart LR
  intake[Plan Spec] -->|spec approved| build[Build Feature]
  build -->|tests pass| ship(Release)
  ship -.->|fix regression| build
\`\`\`
`;

  const parsedWf = parsePastedImportContent(pastedWf);
  assert.equal(parsedWf.sourceKind, 'workflow-markdown');
  assert.equal(parsedWf.detectedHarness, 'github-claude');
  assert.equal(parsedWf.stations?.length, 3);
  assert.deepEqual(
    parsedWf.stations?.map((s) => s.label),
    ['Plan Spec', 'Build Feature', 'Release'],
  );
  assert.equal(parsedWf.edges?.length, 3);
  assert.equal(parsedWf.edges?.[0]?.label, 'spec approved');
  assert.equal(parsedWf.edges?.[2]?.conditionType, 'retry');

  const ws = createInitialWorkspace(createInitialPipelineState('opencode'));
  const parsedJson = parsePastedImportContent(serializeWorkspaceBackup(ws));
  assert.equal(parsedJson.sourceKind, 'workspace-backup');
  assert.equal(parsedJson.workspaceBackup?.workflows.length, 1);
});
