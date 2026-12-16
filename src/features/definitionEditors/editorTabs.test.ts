import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  closeEditorTabInList,
  isTabEditableKind,
  openEditorTabInList,
  removeTabsForDefinitionInList,
  syncSavedEditorTabInList,
  updateEditorTabInList,
} from './editorTabs.ts';
import {
  extractAgentFrontmatterFields,
  extractSkillFrontmatterFields,
  extractStationFrontmatterFields,
  upsertFrontmatterList,
  upsertFrontmatterScalar,
} from './frontmatterSync.ts';

test('isTabEditableKind routes workflow policies to editor tabs', () => {
  assert.equal(isTabEditableKind('station'), true);
  assert.equal(isTabEditableKind('agent'), true);
  assert.equal(isTabEditableKind('skill'), true);
  assert.equal(isTabEditableKind('workflow'), true);
  const created = openEditorTabInList([], { definition: null, kind: 'workflow' }, 1);
  assert.equal(created.tabs[0].title, 'New Workflow Policy');
  const existing = openEditorTabInList(created.tabs, {
    definition: { id: 'policy-1', name: 'Security', kind: 'workflow' },
    kind: 'workflow',
  }, created.nextSequence);
  assert.equal(existing.activeTabId, 'def:policy-1');
});

test('openEditorTabInList opens a new tab and deduplicates existing definitions by id', () => {
  const first = openEditorTabInList(
    [],
    {
      definition: { id: 'station-1', name: 'Architecture Review', kind: 'station' },
      kind: 'station',
    },
    1,
  );
  assert.equal(first.tabs.length, 1);
  assert.equal(first.activeTabId, 'def:station-1');
  assert.equal(first.tabs[0].title, 'Architecture Review');
  assert.equal(first.tabs[0].isNew, false);

  const second = openEditorTabInList(
    first.tabs,
    {
      definition: { id: 'agent-1', name: 'Code Reviewer', kind: 'agent' },
      kind: 'agent',
    },
    first.nextSequence,
  );
  assert.equal(second.tabs.length, 2);
  assert.equal(second.activeTabId, 'def:agent-1');

  // Re-opening station-1 focuses the existing tab instead of duplicating
  const refocus = openEditorTabInList(
    second.tabs,
    {
      definition: { id: 'station-1', name: 'Architecture Review', kind: 'station' },
      kind: 'station',
    },
    second.nextSequence,
  );
  assert.equal(refocus.tabs.length, 2);
  assert.equal(refocus.activeTabId, 'def:station-1');
});

test('openEditorTabInList allows multiple distinct untitled tabs and syncs after save', () => {
  const created1 = openEditorTabInList([], { definition: null, kind: 'skill' }, 1);
  assert.equal(created1.tabs[0].tabId, 'new:skill:1');
  assert.equal(created1.tabs[0].title, 'New Skill');
  assert.equal(created1.tabs[0].isNew, true);

  const created2 = openEditorTabInList(
    created1.tabs,
    { definition: null, kind: 'skill' },
    created1.nextSequence,
  );
  assert.equal(created2.tabs.length, 2);
  assert.equal(created2.tabs[1].tabId, 'new:skill:2');

  const dirty = updateEditorTabInList(created2.tabs, 'new:skill:1', {
    title: 'OWASP Audit',
    isDirty: true,
  });
  assert.equal(dirty[0].isDirty, true);
  assert.equal(dirty[0].title, 'OWASP Audit');

  const synced = syncSavedEditorTabInList(dirty, 'new:skill:1', 'new:skill:1', {
    id: 'skill-owasp-1234',
    name: 'OWASP Audit',
  });
  assert.equal(synced.tabs[0].definitionId, 'skill-owasp-1234');
  assert.equal(synced.tabs[0].isNew, false);
  assert.equal(synced.tabs[0].isDirty, false);
});

test('closeEditorTabInList activates adjacent tab or returns null when last tab closes', () => {
  const s1 = openEditorTabInList(
    [],
    { definition: { id: 'a', name: 'A', kind: 'station' }, kind: 'station' },
    1,
  );
  const s2 = openEditorTabInList(
    s1.tabs,
    { definition: { id: 'b', name: 'B', kind: 'agent' }, kind: 'agent' },
    s1.nextSequence,
  );
  const s3 = openEditorTabInList(
    s2.tabs,
    { definition: { id: 'c', name: 'C', kind: 'skill' }, kind: 'skill' },
    s2.nextSequence,
  );

  // Closing inactive tab keeps current active tab
  const closedInactive = closeEditorTabInList(s3.tabs, 'def:c', 'def:a');
  assert.equal(closedInactive.tabs.length, 2);
  assert.equal(closedInactive.activeTabId, 'def:c');

  // Closing active last tab falls back to remaining tab
  const closedActive = closeEditorTabInList(closedInactive.tabs, 'def:c', 'def:c');
  assert.equal(closedActive.tabs.length, 1);
  assert.equal(closedActive.activeTabId, 'def:b');

  // Closing final tab clears activeTabId
  const closedFinal = closeEditorTabInList(closedActive.tabs, 'def:b', 'def:b');
  assert.equal(closedFinal.tabs.length, 0);
  assert.equal(closedFinal.activeTabId, null);

  // Removing tabs for deleted definition
  const removed = removeTabsForDefinitionInList(s3.tabs, 'def:b', 'b');
  assert.equal(removed.tabs.length, 2);
  assert.equal(removed.activeTabId, 'def:c');
});

test('upsertFrontmatterList and upsertFrontmatterScalar preserve body and other YAML keys', () => {
  const source = `---
name: Code Review
type: station
description: Review pull requests.
inputs:
  - diff.patch
outputs:
  - review.md
---

# Code Review

Review everything carefully.
`;

  const updatedOutputs = upsertFrontmatterList(source, 'outputs', [
    'review.md',
    'approval-checklist.md',
  ]);
  const extracted = extractStationFrontmatterFields(updatedOutputs);
  assert.deepEqual(extracted.inputs, ['diff.patch']);
  assert.deepEqual(extracted.outputs, ['review.md', 'approval-checklist.md']);
  assert.match(updatedOutputs, /Review everything carefully\./);

  const updatedDesc = upsertFrontmatterScalar(
    updatedOutputs,
    'description',
    'Audit code quality: security & style',
  );
  const extracted2 = extractStationFrontmatterFields(updatedDesc);
  assert.equal(extracted2.description, 'Audit code quality: security & style');
  assert.deepEqual(extracted2.outputs, ['review.md', 'approval-checklist.md']);

  const clearedInputs = upsertFrontmatterList(updatedDesc, 'inputs', []);
  assert.deepEqual(extractStationFrontmatterFields(clearedInputs).inputs, []);
  assert.deepEqual(extractStationFrontmatterFields(clearedInputs).outputs, [
    'review.md',
    'approval-checklist.md',
  ]);
});

test('extractAgentFrontmatterFields and extractSkillFrontmatterFields parse structured fields', () => {
  const agentMd = `---
name: security-reviewer
description: Audits auth and data flows.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: false
---

# Agent
`;
  const agent = extractAgentFrontmatterFields(agentMd);
  assert.equal(agent.name, 'security-reviewer');
  assert.equal(agent.mode, 'subagent');
  assert.equal(agent.model, 'anthropic/claude-sonnet-4-5');
  assert.equal(agent.temperature, '0.2');
  assert.deepEqual(agent.toolsSummary, ['read: true', 'write: false']);

  const skillMd = `---
name: owasp-audit
description: Check OWASP top 10 issues.
license: MIT
compatibility: opencode
allowed-tools: Read Grep
---

# Skill
`;
  const skill = extractSkillFrontmatterFields(skillMd);
  assert.equal(skill.slugName, 'owasp-audit');
  assert.equal(skill.license, 'MIT');
  assert.equal(skill.compatibility, 'opencode');
  assert.equal(skill.allowedTools, 'Read Grep');
});
