import test from 'node:test';
import assert from 'node:assert/strict';
import type { BinaryFileAsset, MarkdownDefinition, PipelineState } from '../types/pipeline.ts';
import { buildExportManifest, generateWorkflowMarkdown } from './workflowGenerator.ts';
import { buildMultiWorkflowExportManifest } from './multiWorkflowExporter.ts';
import { lintPipeline } from './pipelineLinter.ts';

const SCRIPT_FILE: BinaryFileAsset = {
  id: 'file-verify-py',
  name: 'Verify Script',
  filename: 'verify.py',
  description: 'Runs schema contract checks',
  mimeType: 'text/x-python',
  sizeBytes: 256,
  storagePath: 'public_files/u1/file-verify-py/verify.py',
  downloadUrl: '/api/binary-files/file-verify-py/content',
  tags: ['skill'],
};

const SCHEMA_FILE: BinaryFileAsset = {
  id: 'file-schema-json',
  name: 'Payload Schema',
  filename: 'schema.json',
  description: '',
  mimeType: 'application/json',
  sizeBytes: 128,
  storagePath: 'public_files/u1/file-schema-json/schema.json',
  downloadUrl: '/api/binary-files/file-schema-json/content',
  tags: ['skill'],
};

const SKILL_WITH_FILES: MarkdownDefinition = {
  id: 'skill-api-testing',
  kind: 'skill',
  name: 'API Testing',
  filename: 'api-testing.md',
  description: 'Contract verification skill',
  content: `---
name: api-testing
description: Contract verification skill
---

# API Testing
Run \`scripts/verify.py\` against \`assets/schema.json\`.
`,
  tags: ['qa'],
  attachedFiles: [
    { binaryFileId: SCRIPT_FILE.id, relativePath: 'scripts/verify.py' },
    { binaryFileId: SCHEMA_FILE.id, relativePath: 'assets/schema.json' },
  ],
};

const STATION_DEF: MarkdownDefinition = {
  id: 'station-qa',
  kind: 'station',
  name: 'Verification',
  filename: 'verification.md',
  description: 'Verify outputs',
  content: `---
name: Verification
type: station
---
# Verification
`,
  tags: ['qa'],
};

function makeBaseState(overrides?: Partial<PipelineState>): PipelineState {
  return {
    workflow: {
      title: 'API Delivery',
      slug: 'api-delivery',
      description: 'Test skill attachments export',
      executionNotes: '',
      targetHarness: 'opencode',
      globalAgentIds: [],
      globalSkillIds: [],
      globalBinaryFileIds: [],
      mcpServerIds: [],
      workflowTemplateId: null,
      workflowPolicyIds: [],
      inlineDefinitions: false,
      variables: [],
    },
    definitions: [STATION_DEF, SKILL_WITH_FILES],
    mcpServers: [],
    binaryFiles: [SCRIPT_FILE, SCHEMA_FILE],
    stations: [
      {
        id: 'st-1',
        definitionId: STATION_DEF.id,
        label: 'Verification',
        x: 0,
        y: 0,
        agentIds: [],
        skillIds: [SKILL_WITH_FILES.id],
      },
    ],
    edges: [],
    ...overrides,
  };
}

test('buildExportManifest nests skill-attached binary files inside skill directories for all harnesses', () => {
  const state = makeBaseState();

  const ocEntries = buildExportManifest(state, { harness: 'opencode', includePipelineJson: true });
  const ocPaths = ocEntries.map((e) => e.path);
  assert.ok(ocPaths.includes('.opencode/skills/api-testing/SKILL.md'));
  assert.ok(ocPaths.includes('.opencode/skills/api-testing/scripts/verify.py'));
  assert.ok(ocPaths.includes('.opencode/skills/api-testing/assets/schema.json'));
  const verifyEntry = ocEntries.find((e) => e.path === '.opencode/skills/api-testing/scripts/verify.py');
  assert.equal(verifyEntry?.isBinary, true);
  assert.equal(verifyEntry?.binaryFileId, SCRIPT_FILE.id);

  const claudePaths = buildExportManifest(state, { harness: 'claude-code' }).map((e) => e.path);
  assert.ok(claudePaths.includes('.claude/skills/api-testing/SKILL.md'));
  assert.ok(claudePaths.includes('.claude/skills/api-testing/scripts/verify.py'));

  const ghPaths = buildExportManifest(state, { harness: 'github-copilot' }).map((e) => e.path);
  assert.ok(ghPaths.includes('.github/skills/api-testing/SKILL.md'));
  assert.ok(ghPaths.includes('.github/skills/api-testing/assets/schema.json'));

  const genericPaths = buildExportManifest(state, { harness: 'generic' }).map((e) => e.path);
  assert.ok(genericPaths.includes('skills/api-testing/SKILL.md'));
  assert.ok(genericPaths.includes('skills/api-testing/scripts/verify.py'));
});

test('WORKFLOW.md lists skill-attached files and dynamically omits them when the skill is unassigned', () => {
  const withSkill = makeBaseState();
  const mdWith = generateWorkflowMarkdown(withSkill, { harness: 'opencode' });
  assert.match(mdWith, /\.opencode\/skills\/api-testing\/scripts\/verify\.py/);
  assert.match(mdWith, /via skill \*\*API Testing\*\*/);

  const withoutSkill = makeBaseState({
    stations: [
      {
        id: 'st-1',
        definitionId: STATION_DEF.id,
        label: 'Verification',
        x: 0,
        y: 0,
        agentIds: [],
        skillIds: [],
      },
    ],
  });
  const manifestWithout = buildExportManifest(withoutSkill, { harness: 'opencode' });
  assert.equal(
    manifestWithout.some((e) => e.path.includes('verify.py')),
    false,
  );
});

test('0-workflow workspace export includes skill-attached files for extraSkillIds', () => {
  const manifest = buildMultiWorkflowExportManifest([], {
    harness: 'opencode',
    collectionName: 'QA Starter Pack',
    extraDefinitions: [SKILL_WITH_FILES],
    allBinaryFiles: [SCRIPT_FILE, SCHEMA_FILE],
  });
  const paths = manifest.entries.map((e) => e.path);
  assert.ok(paths.includes('.opencode/skills/api-testing/SKILL.md'));
  assert.ok(paths.includes('.opencode/skills/api-testing/scripts/verify.py'));
  assert.ok(paths.includes('.opencode/skills/api-testing/assets/schema.json'));
});

test('lintPipeline warns when an assigned skill references a missing binary file', () => {
  const state = makeBaseState({
    binaryFiles: [SCRIPT_FILE], // SCHEMA_FILE missing
  });
  const report = lintPipeline(state);
  const missingDiag = report.diagnostics.find((d) => d.code === 'missing-skill-file');
  assert.ok(missingDiag);
  assert.equal(missingDiag.severity, 'warning');
  assert.match(missingDiag.detail, /assets\/schema\.json/);
});
