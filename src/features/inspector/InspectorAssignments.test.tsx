import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { InspectorPanel } from '../../components/InspectorPanel';
import { createInitialPipelineState } from '../../data/starterLibrary';
import type { PipelineState } from '../../types/pipeline';

function renderInspector(state: PipelineState, selectedStationId: string | null) {
  return renderToStaticMarkup(
    <InspectorPanel
      workflow={state.workflow}
      stations={state.stations}
      edges={state.edges}
      definitions={state.definitions}
      selectedStationId={selectedStationId}
      selectedEdgeId={null}
      generatedMarkdown=""
      resolveVariables={false}
      onToggleResolveVariables={() => {}}
      artifactContracts={{}}
      onUpdateWorkflow={() => {}}
      onChangeWorkflowHarness={() => {}}
      onUpdateStation={() => {}}
      onRemoveFromStation={() => {}}
      onRemoveGlobal={() => {}}
      onDeleteStation={() => {}}
      onConnectStations={() => {}}
      onSelectEdge={() => {}}
      onUpdateEdge={() => {}}
      onDeleteEdge={() => {}}
      onEditDefinition={() => {}}
    />,
  );
}

test('station inspector shows only direct assignments and retains unavailable references', () => {
  const state = createInitialPipelineState();
  const station = state.stations[0];
  station.agentIds = ['agent-systems-architect', 'missing-agent'];
  station.skillIds = ['skill-spec-writing', 'agent-orchestrator'];
  const html = renderInspector(state, station.id);

  assert.match(html, /Systems Architect/);
  assert.match(html, /Acceptance Spec Writing/);
  assert.match(html, /Unavailable AI agent \(missing-agent\)/);
  assert.match(html, /Unavailable skill \(agent-orchestrator\)/);
  assert.doesNotMatch(html, /OpenCode Engineer/);
  assert.doesNotMatch(html, /Git &amp; Diff Hygiene/);
});

test('workflow inspector shows only global assignments even when a definition is incompatible', () => {
  const state = createInitialPipelineState();
  state.workflow.targetHarness = 'github-claude';
  state.workflow.globalAgentIds = ['agent-orchestrator'];
  state.workflow.globalSkillIds = ['skill-tdd-verification', 'missing-skill'];
  const html = renderInspector(state, null);

  assert.match(html, /Pipeline Orchestrator/);
  assert.match(html, /Unit Test Verification/);
  assert.match(html, /Unavailable skill \(missing-skill\)/);
  assert.doesNotMatch(html, /Systems Architect/);
  assert.doesNotMatch(html, /Acceptance Spec Writing/);
});

test('empty assignment lists explain how to add definitions', () => {
  const state = createInitialPipelineState();
  state.stations[0].agentIds = [];
  state.stations[0].skillIds = [];
  state.workflow.globalAgentIds = [];
  state.workflow.globalSkillIds = [];

  const stationHtml = renderInspector(state, state.stations[0].id);
  assert.match(stationHtml, /No AI agents assigned directly to this station/);
  assert.match(stationHtml, /No skills assigned directly to this station/);

  const workflowHtml = renderInspector(state, null);
  assert.match(workflowHtml, /No workflow-wide AI agents assigned/);
  assert.match(workflowHtml, /No workflow-wide skills assigned/);
});
