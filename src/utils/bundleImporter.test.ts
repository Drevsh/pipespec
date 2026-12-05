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
import { createInitialWorkspace, serializeWorkspaceBackup } from './workspaceStore';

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

test('analyzeImportedFiles round-trips a full exported PipeSpec zip bundle faithfully', async () => {
  const starter = createInitialPipelineState('opencode');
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

  const rawFiles: { path: string; content: string }[] = [];
  for (const entry of Object.values(loaded.files)) {
    if (entry.dir) continue;
    rawFiles.push({ path: entry.name, content: await entry.async('string') });
  }

  const bundle = analyzeImportedFiles(rawFiles, 'feature-delivery-opencode.zip');
  assert.equal(bundle.sourceKind, 'pipespec-bundle');
  assert.equal(bundle.detectedHarness, 'opencode');
  assert.equal(bundle.stations?.length, starter.stations.length);
  assert.equal(bundle.edges?.length, starter.edges.length);
  assert.ok(bundle.definitions.length >= 6);

  const rebuilt = buildPipelineStateFromImport(bundle, []);
  assert.equal(rebuilt.workflow.title, starter.workflow.title);
  assert.equal(rebuilt.workflow.variables?.length, starter.workflow.variables?.length);
  assert.equal(rebuilt.edges.find((e) => e.id === 'edge-2')?.requiresApproval, true);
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
