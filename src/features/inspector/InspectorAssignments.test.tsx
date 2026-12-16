import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DefinitionModal } from '../../components/DefinitionModal';
import { InspectorPanel } from '../../components/InspectorPanel';
import { createInitialPipelineState } from '../../data/starterLibrary';
import type { PipelineState } from '../../types/pipeline';

function renderInspector(state: PipelineState, selectedStationId: string | null, selectedEdgeId: string | null = null) {
  return renderToStaticMarkup(
    <InspectorPanel
      workflow={state.workflow}
      stations={state.stations}
      edges={state.edges}
      definitions={state.definitions}
      binaryFiles={state.binaryFiles || []}
      selectedStationId={selectedStationId}
      selectedEdgeId={selectedEdgeId}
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
      onUpdateEdge={() => {}}
      onDeleteEdge={() => {}}
      onEditDefinition={() => {}}
    />,
  );
}

test('station inspector omits outgoing connections while selected edges remain editable', () => {
  const state = createInitialPipelineState();
  const stationHtml = renderInspector(state, state.stations[0].id);
  assert.doesNotMatch(stationHtml, /Outgoing Connections|Connect to downstream station/);
  const edgeHtml = renderInspector(state, null, state.edges[0].id);
  assert.match(edgeHtml, /Connection Transition/);
  assert.match(edgeHtml, /Edge transition condition/);
});

test('station inspector shows clickable summary cards with descriptions instead of checkboxes', () => {
  const state = createInitialPipelineState();
  const station = state.stations[0];
  station.agentIds = ['agent-systems-architect', 'missing-agent'];
  station.skillIds = ['skill-spec-writing', 'agent-orchestrator'];
  const html = renderInspector(state, station.id);

  assert.match(html, /Systems Architect/);
  assert.match(html, /Acceptance Spec Writing/);
  assert.match(html, /data-testid="inspect-station-agent-agent-systems-architect"/);
  assert.match(html, /data-testid="inspect-station-skill-skill-spec-writing"/);
  for (const label of ['Preview station', 'Edit station source', 'Edit Systems Architect', 'Edit Acceptance Spec Writing']) {
    assert.match(html, new RegExp(`<button[^>]*aria-label="${label}"[^>]*><svg[^>]*>[\\s\\S]*?<\\/svg><\\/button>`));
  }
  assert.equal((html.match(/type="checkbox"/g) || []).length, 1);
  assert.match(html, /<label[^>]*><input type="checkbox"[^>]*\/>Optional<\/label>/);
  assert.doesNotMatch(html, /May be skipped when not applicable/);
  assert.match(html, /Unavailable AI agent \(missing-agent\)/);
  assert.match(html, /Remove unavailable AI agent missing-agent/);
  assert.match(html, /Unavailable skill \(agent-orchestrator\)/);
  assert.match(html, /Remove unavailable skill agent-orchestrator/);
  assert.doesNotMatch(html, /OpenCode Engineer/);
  assert.doesNotMatch(html, /Git &amp; Diff Hygiene/);
});

test('station inspector distinguishes optional stations from legacy required stations', () => {
  const state = createInitialPipelineState();
  const station = state.stations[0];
  assert.doesNotMatch(renderInspector(state, station.id), /type="checkbox"[^>]*checked/);
  station.optional = true;
  assert.match(renderInspector(state, station.id), /type="checkbox"[^>]*checked/);
  station.optional = false;
  assert.doesNotMatch(renderInspector(state, station.id), /type="checkbox"[^>]*checked/);
});

test('station inspector does not display station, agent, or skill tags', () => {
  const state = createInitialPipelineState();
  const station = state.stations[0];
  const ids = [station.definitionId, station.agentIds[0], station.skillIds[0]];
  const tags = ['station-filter-tag', 'agent-filter-tag', 'skill-filter-tag'];
  ids.forEach((id, index) => {
    const definition = state.definitions.find((item) => item.id === id);
    assert.ok(definition);
    definition.tags = [tags[index]];
  });

  const html = renderInspector(state, station.id);
  for (const tag of tags) assert.doesNotMatch(html, new RegExp(tag));
});

test('workflow inspector shows inspectable global summary cards even when a definition is incompatible', () => {
  const state = createInitialPipelineState();
  state.workflow.targetHarness = 'github-claude';
  state.workflow.globalAgentIds = ['agent-orchestrator'];
  state.workflow.globalSkillIds = ['skill-tdd-verification', 'missing-skill'];
  const html = renderInspector(state, null);

  assert.match(html, /role="tab"[^>]*>WORKFLOW\.md<\/button>/);
  assert.match(html, /Pipeline Orchestrator/);
  assert.match(html, /Unit Test Verification/);
  assert.match(html, /data-testid="inspect-global-agent-agent-orchestrator"/);
  assert.match(html, /data-testid="inspect-global-skill-skill-tdd-verification"/);
  for (const label of ['Edit Pipeline Orchestrator', 'Edit Unit Test Verification']) {
    assert.match(html, new RegExp(`<button[^>]*aria-label="${label}"[^>]*><svg[^>]*>[\\s\\S]*?<\\/svg><\\/button>`));
  }
  assert.match(html, /Unavailable skill \(missing-skill\)/);
  assert.match(html, /Remove unavailable global skill missing-skill/);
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

test('DefinitionModal previewOnly mode renders non-editable markdown preview without form controls', () => {
  const state = createInitialPipelineState();
  const skill = state.definitions.find((d) => d.id === 'skill-spec-writing');
  assert.ok(skill);

  const html = renderToStaticMarkup(
    <DefinitionModal
      initialDefinition={skill}
      defaultKind={skill.kind}
      previewOnly
      onSave={() => {}}
      onDelete={() => {}}
      onClose={() => {}}
    />,
  );

  assert.match(html, /data-testid="definition-preview-modal"/);
  assert.match(html, /Skill: Acceptance Spec Writing/);
  assert.match(html, /data-testid="rendered-markdown"/);
  assert.match(html, /Preview only · Edit in the Library drawer/);
  assert.doesNotMatch(html, /Edit Skill:/);
  assert.doesNotMatch(html, /<form[\s>]/);
  assert.doesNotMatch(html, /<textarea[\s>]/);
  assert.doesNotMatch(html, /<input[\s>]/);
  assert.doesNotMatch(html, /<select[\s>]/);
  assert.doesNotMatch(html, />Source<\/button>/);
  assert.doesNotMatch(html, /Update Skill/);
  assert.doesNotMatch(html, /Delete Skill/);
  assert.doesNotMatch(html, /definition-readonly-banner/);
});

test('station preview offers an editor tab when the action is available', () => {
  const state = createInitialPipelineState();
  const station = state.definitions.find((d) => d.id === state.stations[0].definitionId);
  assert.ok(station);
  const html = renderToStaticMarkup(
    <DefinitionModal
      initialDefinition={station}
      defaultKind="station"
      previewOnly
      onOpenInEditor={() => {}}
      onSave={() => {}}
      onClose={() => {}}
    />,
  );
  assert.match(html, /Station: Requirements Intake/);
  assert.match(html, />Open in Editor Tab<\/button>/);
  assert.doesNotMatch(html, /Edit in the Library drawer/);
});

test('DefinitionModal default mode remains editable for the Library drawer', () => {
  const state = createInitialPipelineState();
  const skill = state.definitions.find((d) => d.id === 'skill-spec-writing');
  assert.ok(skill);

  const html = renderToStaticMarkup(
    <DefinitionModal
      initialDefinition={skill}
      defaultKind={skill.kind}
      onSave={() => {}}
      onDelete={() => {}}
      onClose={() => {}}
    />,
  );

  assert.doesNotMatch(html, /data-testid="definition-preview-modal"/);
  assert.match(html, /Edit Skill: Acceptance Spec Writing/);
  assert.match(html, /<form[\s>]/);
  assert.match(html, /<textarea[\s>]/);
  assert.match(html, />Source<\/button>/);
  assert.match(html, />Preview<\/button>/);
  assert.match(html, /Update Skill/);
  assert.match(html, /Delete Skill/);
});

test('DefinitionModal displays skill attached files read-only in previewOnly mode and editable in Library edit mode', () => {
  const state = createInitialPipelineState();
  const baseSkill = state.definitions.find((d) => d.id === 'skill-spec-writing');
  assert.ok(baseSkill);

  const skillWithFile = {
    ...baseSkill,
    attachedFiles: [{ binaryFileId: 'bin-check-1', relativePath: 'scripts/check.py' }],
  };
  const binaryFiles = [
    {
      id: 'bin-check-1',
      name: 'Check Script',
      filename: 'check.py',
      description: 'Verification helper',
      mimeType: 'text/x-python',
      sizeBytes: 2048,
      tags: [],
      storagePath: 'public/bin-check-1/check.py',
      downloadUrl: '/api/v1/files/bin-check-1/content',
    },
    {
      id: 'bin-extra-2',
      name: 'Schema Spec',
      filename: 'schema.json',
      description: 'JSON schema',
      mimeType: 'application/json',
      sizeBytes: 512,
      tags: [],
      storagePath: 'public/bin-extra-2/schema.json',
      downloadUrl: '/api/v1/files/bin-extra-2/content',
    },
  ];

  const previewHtml = renderToStaticMarkup(
    <DefinitionModal
      initialDefinition={skillWithFile}
      defaultKind="skill"
      binaryFiles={binaryFiles}
      previewOnly
      onSave={() => {}}
      onClose={() => {}}
    />,
  );
  assert.match(previewHtml, /data-testid="preview-skill-attached-files"/);
  assert.match(previewHtml, /Check Script/);
  assert.match(previewHtml, /scripts\/check\.py/);
  assert.doesNotMatch(previewHtml, /<input[\s>]/);
  assert.doesNotMatch(previewHtml, /<select[\s>]/);

  const editHtml = renderToStaticMarkup(
    <DefinitionModal
      initialDefinition={skillWithFile}
      defaultKind="skill"
      binaryFiles={binaryFiles}
      onSave={() => {}}
      onClose={() => {}}
    />,
  );
  assert.match(editHtml, /data-testid="skill-attached-files-editor"/);
  assert.match(editHtml, /data-testid="skill-attached-file-row-bin-check-1"/);
  assert.match(editHtml, /data-testid="skill-attach-existing-select"/);
  assert.match(editHtml, /Schema Spec/);
});

test('station and workflow inspectors dynamically link and unlink skill-attached files', () => {
  const state = createInitialPipelineState();
  const baseSkill = state.definitions.find((d) => d.id === 'skill-spec-writing');
  assert.ok(baseSkill);
  baseSkill.attachedFiles = [{ binaryFileId: 'bin-helper-1', relativePath: 'scripts/verify.sh' }];
  state.binaryFiles = [
    {
      id: 'bin-helper-1',
      name: 'Verify Script',
      filename: 'verify.sh',
      description: 'Runs verification checks',
      mimeType: 'text/x-shellscript',
      sizeBytes: 1024,
      tags: [],
      storagePath: 'public/bin-helper-1/verify.sh',
      downloadUrl: '/api/v1/files/bin-helper-1/content',
    },
  ];

  const station = state.stations[0];
  station.skillIds = [baseSkill.id];
  const assignedStationHtml = renderInspector(state, station.id);
  assert.match(assignedStationHtml, /data-testid="inspect-station-skill-file-skill-spec-writing-bin-helper-1"/);
  assert.match(assignedStationHtml, /via Acceptance Spec Writing/);
  assert.match(assignedStationHtml, /scripts\/verify\.sh/);

  station.skillIds = [];
  const unassignedStationHtml = renderInspector(state, station.id);
  assert.doesNotMatch(unassignedStationHtml, /inspect-station-skill-file-skill-spec-writing-bin-helper-1/);

  state.workflow.globalSkillIds = [baseSkill.id];
  const assignedGlobalHtml = renderInspector(state, null);
  assert.match(assignedGlobalHtml, /data-testid="inspect-global-skill-file-skill-spec-writing-bin-helper-1"/);
  assert.match(assignedGlobalHtml, /via Acceptance Spec Writing/);

  state.workflow.globalSkillIds = [];
  const unassignedGlobalHtml = renderInspector(state, null);
  assert.doesNotMatch(unassignedGlobalHtml, /inspect-global-skill-file-skill-spec-writing-bin-helper-1/);
});
