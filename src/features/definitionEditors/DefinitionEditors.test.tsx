import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState } from '../../data/starterLibrary';
import { AgentEditorTab } from './AgentEditorTab';
import { OpenEditorTabsBar } from './OpenEditorTabsBar';
import { SkillEditorTab } from './SkillEditorTab';
import { StationEditorTab } from './StationEditorTab';

test('StationEditorTab renders Artifact Contracts, workflow usage, and Split/Source/Preview controls', () => {
  const state = createInitialPipelineState();
  const stationDef = state.definitions.find((d) => d.kind === 'station');
  assert.ok(stationDef);

  const html = renderToStaticMarkup(
    createElement(StationEditorTab, {
      tabId: `def:${stationDef.id}`,
      initialDefinition: stationDef,
      isActive: true,
      isReadOnly: false,
      canvasStations: state.stations,
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
      onJumpToCanvasStation: () => {},
    }),
  );

  assert.match(html, /data-testid="definition-editor-tab-station"/);
  assert.match(html, /data-testid="station-artifact-contracts"/);
  assert.match(html, /Expected Inputs/);
  assert.match(html, /Produced Outputs/);
  assert.match(html, /Station Playbook \(Markdown\)/);
  assert.match(html, /Active Workflow Usage/);
  assert.match(html, /Save Changes/);
});

test('AgentEditorTab renders Runtime & Delegation config and Harness Spec Validation', () => {
  const state = createInitialPipelineState();
  const agentDef = state.definitions.find((d) => d.kind === 'agent');
  assert.ok(agentDef);

  const html = renderToStaticMarkup(
    createElement(AgentEditorTab, {
      tabId: `def:${agentDef.id}`,
      initialDefinition: agentDef,
      workflowHarness: 'opencode',
      isActive: true,
      isReadOnly: false,
      isGloballyAssigned: false,
      assignedStations: [],
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
      onJumpToCanvasStation: () => {},
    }),
  );

  assert.match(html, /data-testid="definition-editor-tab-agent"/);
  assert.match(html, /data-testid="agent-runtime-config"/);
  assert.match(html, /data-testid="frontmatter-validation-panel"/);
  assert.match(html, /OpenCode Mode/);
  assert.match(html, /Permission Mode/);
  assert.match(html, /Agent System Prompt &amp; Frontmatter/);
});

test('SkillEditorTab renders Attached Files dropzone, SKILL.md metadata, and Harness Spec Validation', () => {
  const state = createInitialPipelineState();
  const skillDef = state.definitions.find((d) => d.kind === 'skill');
  assert.ok(skillDef);

  const html = renderToStaticMarkup(
    createElement(SkillEditorTab, {
      tabId: `def:${skillDef.id}`,
      initialDefinition: skillDef,
      workflowHarness: 'opencode',
      binaryFiles: [],
      onUploadBinaryFileForSkill: async () => null,
      isActive: true,
      isReadOnly: false,
      isGloballyAssigned: false,
      assignedStations: [],
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
      onJumpToCanvasStation: () => {},
    }),
  );

  assert.match(html, /data-testid="definition-editor-tab-skill"/);
  assert.match(html, /data-testid="skill-attached-files-editor"/);
  assert.match(html, /data-testid="frontmatter-validation-panel"/);
  assert.match(html, /SKILL\.md Instructions &amp; Checklist/);
  assert.match(html, /Skill ID \(kebab-case\)/);
});

test('OpenEditorTabsBar renders workspace anchor tab and open Station/Agent/Skill tabs with unsaved markers', () => {
  const html = renderToStaticMarkup(
    createElement(OpenEditorTabsBar, {
      activeView: 'editor',
      activeTabId: 'def:skill-1',
      tabs: [
        {
          tabId: 'def:st-1',
          kind: 'station',
          definitionId: 'st-1',
          title: 'Requirements & Spec',
          isNew: false,
          isDirty: false,
        },
        {
          tabId: 'def:skill-1',
          kind: 'skill',
          definitionId: 'skill-1',
          title: 'OWASP Audit',
          isNew: false,
          isDirty: true,
        },
      ],
      onSelectWorkspaceView: () => {},
      onSelectTab: () => {},
      onRequestCloseTab: () => {},
    }),
  );

  assert.match(html, /data-testid="open-editor-tabs-bar"/);
  assert.match(html, /Pipeline Editor/);
  assert.match(html, /Requirements &amp; Spec/);
  assert.match(html, /OWASP Audit/);
  assert.match(html, /aria-label="Unsaved changes"/);
  assert.match(html, /aria-label="Close OWASP Audit tab"/);
});
