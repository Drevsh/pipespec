import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import { lintPipeline } from './pipelineLinter';

test('lintPipeline reports zero errors on starter pipeline', () => {
  const state = createInitialPipelineState();
  const report = lintPipeline(state);

  assert.equal(report.errorCount, 0);
  assert.equal(report.warningCount, 0);
  assert.equal(report.diagnostics.length, 0);
});

test('lintPipeline detects cyclic edges and isolated stations without warning on blank edge labels', () => {
  const state = createInitialPipelineState();
  const first = state.stations[0];
  const last = state.stations[state.stations.length - 1];

  // Add a cycle back-edge and an isolated station with duplicate title
  const mutated = {
    ...state,
    stations: [
      ...state.stations,
      {
        id: 'st-isolated',
        definitionId: first.definitionId,
        label: first.label,
        x: 900,
        y: 400,
        agentIds: [],
        skillIds: [],
      },
    ],
    edges: [
      ...state.edges,
      {
        id: 'edge-back',
        sourceId: last.id,
        targetId: first.id,
        label: '',
      },
    ],
  };

  const report = lintPipeline(mutated);
  assert.equal(report.errorCount > 0, true);
  assert.equal(
    report.diagnostics.some((d) => d.code === 'cycle' && d.severity === 'error'),
    true,
  );
  assert.equal(
    report.diagnostics.some(
      (d) => d.code === 'isolated-station' && d.target.kind === 'station' && d.target.stationId === 'st-isolated',
    ),
    true,
  );
  assert.equal(
    report.diagnostics.some(
      (d) => d.code === 'duplicate-station-title' && d.target.kind === 'station' && d.target.stationId === 'st-isolated',
    ),
    true,
  );
  assert.equal(report.stationSeverity[first.id], 'error');
  assert.equal(report.edgeSeverity['edge-back'], undefined);
  assert.equal(report.diagnostics.some((d) => d.id === 'empty-edge-edge-back'), false);
});

test('blank labels do not suppress retry loop warnings', () => {
  const state = createInitialPipelineState();
  state.edges[0] = { ...state.edges[0], label: '', conditionType: 'retry', maxRetries: 0 };
  const report = lintPipeline(state);
  assert.equal(report.edgeSeverity[state.edges[0].id], 'warning');
  assert.equal(report.diagnostics.some((d) => d.code === 'unbounded-retry'), true);
  assert.equal(report.diagnostics.some((d) => d.id === `empty-edge-${state.edges[0].id}`), false);
});

test('lintPipeline flags missing definitions, invalid assigned frontmatter, and unassigned agents/skills', () => {
  const state = createInitialPipelineState();
  const brokenSkillId = 'sk-broken-test';

  const mutated = {
    ...state,
    workflow: {
      ...state.workflow,
      globalAgentIds: [],
      globalSkillIds: [],
    },
    definitions: [
      ...state.definitions,
      {
        id: brokenSkillId,
        kind: 'skill' as const,
        name: 'Broken Skill',
        filename: 'broken-skill.md',
        description: 'No frontmatter',
        tags: [],
        content: '# Broken skill missing YAML frontmatter',
      },
    ],
    stations: [
      {
        id: 'st-unassigned',
        definitionId: 'does-not-exist',
        label: 'Orphan Step',
        x: 100,
        y: 100,
        agentIds: [],
        skillIds: [brokenSkillId],
      },
    ],
    edges: [],
  };

  const report = lintPipeline(mutated);
  assert.equal(report.diagnostics.some((d) => d.code === 'missing-definition'), true);
  assert.equal(
    report.diagnostics.some(
      (d) => d.code === 'frontmatter-error' && d.target.kind === 'definition' && d.target.definitionId === brokenSkillId,
    ),
    true,
  );
  assert.equal(report.diagnostics.some((d) => d.code === 'unassigned-agent'), true);
});

test('lintPipeline passes cleanly for both OpenCode and GitHub/Claude presets and flags harness-mismatch', () => {
  const ocState = createInitialPipelineState('opencode');
  const ghState = createInitialPipelineState('github-claude');

  assert.equal(lintPipeline(ocState).errorCount, 0);
  assert.equal(lintPipeline(ocState).warningCount, 0);
  assert.equal(lintPipeline(ghState).errorCount, 0);
  assert.equal(lintPipeline(ghState).warningCount, 0);

  // Assign a GitHub/Claude-only agent onto an OpenCode workflow
  const mismatched = {
    ...ocState,
    stations: ocState.stations.map((s, idx) =>
      idx === 0 ? { ...s, agentIds: [...s.agentIds, 'agent-senior-engineer'] } : s,
    ),
  };
  const report = lintPipeline(mismatched);
  assert.equal(
    report.diagnostics.some(
      (d) =>
        d.code === 'harness-mismatch' &&
        d.severity === 'error' &&
        d.target.kind === 'definition' &&
        d.target.definitionId === 'agent-senior-engineer',
    ),
    true,
  );
});

test('lintPipeline reports stations with no assigned skills as info rather than warning', () => {
  const ocState = createInitialPipelineState('opencode');
  const noSkillsState = {
    ...ocState,
    workflow: {
      ...ocState.workflow,
      globalSkillIds: [],
    },
    stations: ocState.stations.map((s) => ({ ...s, skillIds: [] })),
  };

  const report = lintPipeline(noSkillsState);
  assert.equal(report.errorCount, 0);
  assert.equal(report.warningCount, 0);
  assert.equal(report.infoCount, noSkillsState.stations.length);
  const firstSkillInfo = report.diagnostics.find((d) => d.code === 'unassigned-skill');
  assert.ok(firstSkillInfo);
  assert.equal(firstSkillInfo.severity, 'info');
  assert.match(firstSkillInfo.detail, /global skills from the OpenCode harness or no special skills/i);
  assert.equal(report.stationSeverity[noSkillsState.stations[0].id], 'info');
});

test('lintPipeline allows bounded retry back-edges without cycle errors and flags unbounded retries, missing artifacts, and undefined variables', () => {
  const state = createInitialPipelineState('opencode');

  // Bounded retry edge from QA back to Implementation should produce ZERO cycle errors
  const withBoundedRetry = {
    ...state,
    edges: [
      ...state.edges,
      {
        id: 'edge-retry-ok',
        sourceId: 'st-qa',
        targetId: 'st-impl',
        conditionType: 'retry' as const,
        maxRetries: 2,
        label: 're-run after fixes',
      },
    ],
  };
  const cleanReport = lintPipeline(withBoundedRetry);
  assert.equal(cleanReport.errorCount, 0);
  assert.equal(cleanReport.warningCount, 0);

  // Unbounded retry + undefined variable + missing upstream artifact
  const problematic = {
    ...state,
    stations: [
      ...state.stations.map((s) =>
        s.id === 'st-impl' ? { ...s, notes: 'Use {{missing_var}} here' } : s,
      ),
      {
        id: 'st-release-missing',
        definitionId: 'station-release-packaging',
        label: 'Release Packaging',
        x: 912,
        y: 48,
        agentIds: ['agent-opencode-qa'],
        skillIds: [],
      },
    ],
    edges: [
      ...state.edges,
      {
        id: 'edge-retry-unbounded',
        sourceId: 'st-qa',
        targetId: 'st-impl',
        conditionType: 'retry' as const,
        maxRetries: 0,
      },
      {
        id: 'edge-to-release',
        sourceId: 'st-intake',
        targetId: 'st-release-missing',
        label: 'skip ahead',
      },
    ],
  };

  const report = lintPipeline(problematic);
  assert.equal(report.errorCount, 0);
  assert.equal(
    report.diagnostics.some((d) => d.code === 'unbounded-retry' && d.target.kind === 'edge'),
    true,
  );
  assert.equal(
    report.diagnostics.some(
      (d) =>
        d.code === 'undefined-variable' &&
        d.subjectName === '{{missing_var}}',
    ),
    true,
  );
  assert.equal(
    report.diagnostics.some(
      (d) =>
        d.code === 'missing-artifact-input' &&
        d.target.kind === 'station' &&
        d.target.stationId === 'st-release-missing',
    ),
    true,
  );
});

test('lintPipeline warns when an assigned MCP server lacks config for the active workflow harness or fails schema checks', () => {
  const githubWorkflow = createInitialPipelineState('github-claude');
  const withUnsupportedMcp = {
    ...githubWorkflow,
    mcpServers: [
      ...(githubWorkflow.mcpServers || []),
      {
        id: 'mcp-oc-only',
        key: 'oc-only',
        name: 'OpenCode Only Server',
        description: 'Only has opencodeJson',
        opencodeJson: JSON.stringify({ type: 'local', command: ['uvx', 'demo'] }),
      },
      {
        id: 'mcp-bad-gh-schema',
        key: 'bad-gh',
        name: 'Bad GitHub Schema',
        description: 'Uses OpenCode fields in githubJson',
        githubJson: JSON.stringify({ type: 'local', command: ['npx', 'demo'] }),
      },
    ],
    workflow: {
      ...githubWorkflow.workflow,
      mcpServerIds: ['mcp-oc-only', 'mcp-bad-gh-schema'],
    },
  };

  const report = lintPipeline(withUnsupportedMcp);
  assert.equal(report.errorCount, 0);
  const mismatch = report.diagnostics.find(
    (d) => d.code === 'mcp-harness-mismatch' && d.target.kind === 'mcp' && d.target.serverId === 'mcp-oc-only',
  );
  assert.ok(mismatch);
  assert.equal(mismatch.severity, 'warning');
  assert.equal(mismatch.target.kind === 'mcp' && mismatch.target.preferredTab, 'github');

  const schemaWarn = report.diagnostics.find(
    (d) => d.code === 'mcp-schema-warning' && d.target.kind === 'mcp' && d.target.serverId === 'mcp-bad-gh-schema',
  );
  assert.ok(schemaWarn);
  assert.equal(schemaWarn.severity, 'warning');
});



