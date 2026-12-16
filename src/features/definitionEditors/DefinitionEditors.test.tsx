import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloneElement, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState } from '../../data/starterLibrary';
import { AgentEditorTab } from './AgentEditorTab';
import { OpenEditorTabsBar } from './OpenEditorTabsBar';
import { PolicyEditorTab } from './PolicyEditorTab';
import { SkillEditorTab } from './SkillEditorTab';
import { StationEditorTab } from './StationEditorTab';

function assertSourceByDefault(html: string) {
  assert.match(html, /<button[^>]*aria-pressed="true"[^>]*>(?:(?!<\/button>)[\s\S])*?<span[^>]*>Source<\/span><\/button>/);
  assert.match(html, /<textarea/);
  assert.doesNotMatch(html, /data-testid="rendered-markdown"/);
}

test('StationEditorTab renders Artifact Contracts and Split/Source/Preview controls', () => {
  const state = createInitialPipelineState();
  const stationDef = state.definitions.find((d) => d.kind === 'station');
  assert.ok(stationDef);

  const editor = createElement(StationEditorTab, {
      tabId: `def:${stationDef.id}`,
      initialDefinition: stationDef,
      isActive: true,
      isReadOnly: false,
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
    });
  const html = renderToStaticMarkup(editor);

  assert.match(html, /data-testid="definition-editor-tab-station"/);
  assertSourceByDefault(html);
  assert.match(renderToStaticMarkup(cloneElement(editor, { initialMarkdownView: 'preview' })), /data-testid="rendered-markdown"/);
  assert.match(html, /data-testid="station-artifact-contracts"/);
  assert.doesNotMatch(html, /Synced with YAML frontmatter for handoff validation across connected stations/);
  assert.match(html, /Expected Inputs/);
  assert.match(html, /Produced Outputs/);
  assert.match(html, /Station Playbook \(Markdown\)/);
  assert.doesNotMatch(html, /Active Workflow Usage|Not currently placed on the active workflow canvas/);
  assert.match(html, /Save Changes/);
});

test('AgentEditorTab renders Runtime & Delegation config and Harness Spec Validation', () => {
  const state = createInitialPipelineState();
  const agentDef = state.definitions.find((d) => d.kind === 'agent');
  assert.ok(agentDef);

  const editor = createElement(AgentEditorTab, {
      tabId: `def:${agentDef.id}`,
      initialDefinition: agentDef,
      workflowHarness: 'opencode',
      isActive: true,
      isReadOnly: false,
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
    });
  const html = renderToStaticMarkup(editor);

  assert.match(html, /data-testid="definition-editor-tab-agent"/);
  assertSourceByDefault(html);
  assert.match(renderToStaticMarkup(cloneElement(editor, { initialMarkdownView: 'preview' })), /data-testid="rendered-markdown"/);
  assert.match(html, /data-testid="agent-runtime-config"/);
  assert.match(html, /data-testid="frontmatter-validation-panel"/);
  assert.match(html, /<h1[^>]*><span[^>]*><input[^>]*aria-label="AI Agent display name"/);
  assert.doesNotMatch(html, /id="agent-name-input"/);
  assert.match(html, /for="agent-temperature-input"[^>]*>Temp<span[^>]*>OpenCode<\/span>/);
  assert.match(html, /for="agent-mode-select"[^>]*>Mode<span[^>]*>OpenCode<\/span>/);
  assert.match(html, /for="agent-permission-select"[^>]*>Permission Mode<span[^>]*>Claude Code<\/span>/);
  assert.match(renderToStaticMarkup(cloneElement(editor, { isReadOnly: true })), /aria-label="AI Agent display name"[^>]*readOnly=""/);
  assert.match(html, /Agent System Prompt &amp; Frontmatter/);
  assert.doesNotMatch(html, /Active Workflow Assignment|Not assigned to any station in the active workflow/);
});

test('SkillEditorTab renders Attached Files dropzone, SKILL.md metadata, and Harness Spec Validation', () => {
  const state = createInitialPipelineState();
  const skillDef = state.definitions.find((d) => d.kind === 'skill');
  assert.ok(skillDef);

  const editor = createElement(SkillEditorTab, {
      tabId: `def:${skillDef.id}`,
      initialDefinition: skillDef,
      workflowHarness: 'opencode',
      binaryFiles: [],
      onUploadBinaryFileForSkill: async () => null,
      isActive: true,
      isReadOnly: false,
      onSave: async () => true,
      onClose: () => {},
      onTabMetaChange: () => {},
    });
  const html = renderToStaticMarkup(editor);

  assert.match(html, /data-testid="definition-editor-tab-skill"/);
  assertSourceByDefault(html);
  assert.match(renderToStaticMarkup(cloneElement(editor, { initialMarkdownView: 'preview' })), /data-testid="rendered-markdown"/);
  assert.match(html, /data-testid="skill-attached-files-editor"/);
  assert.match(html, /data-testid="frontmatter-validation-panel"/);
  assert.match(html, /SKILL\.md Instructions &amp; Checklist/);
  assert.match(html, /Skill ID \(kebab-case\)/);
  assert.doesNotMatch(html, /Active Workflow Assignment|Not assigned to any station in the active workflow/);
});

test('PolicyEditorTab opens in source view and preserves mandatory and read-only state', () => {
  const state = createInitialPipelineState();
  const policy = state.definitions.find((d) => d.kind === 'workflow');
  assert.ok(policy);
  const editor = createElement(PolicyEditorTab, {
    initialDefinition: { ...policy, mandatory: true },
    isActive: true,
    isReadOnly: false,
    onSave: async () => true,
    onClose: () => {},
    onTabMetaChange: () => {},
  });
  const html = renderToStaticMarkup(editor);
  assert.match(html, /data-testid="definition-editor-tab-workflow"/);
  assertSourceByDefault(html);
  assert.match(html, /type="checkbox" checked=""/);
  assert.match(html, /Mandatory: automatically assign this policy to workflows/);
  assert.match(renderToStaticMarkup(cloneElement(editor, { initialMarkdownView: 'preview' })), /data-testid="rendered-markdown"/);
  const readOnly = renderToStaticMarkup(cloneElement(editor, { isReadOnly: true }));
  assert.match(readOnly, /data-testid="definition-readonly-banner"/);
  assert.match(readOnly, /type="checkbox" disabled="" checked=""/);
  assert.doesNotMatch(readOnly, /data-testid="definition-editor-save-button"/);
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
