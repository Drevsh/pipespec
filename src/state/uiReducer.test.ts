import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialEditorUiState, editorUiReducer } from './uiReducer';

test('opening the full markdown preview closes the mobile inspector drawer', () => {
  const initial = createInitialEditorUiState({
    initialStationId: null,
    initialPanelLayout: { left: true, right: true },
  });
  const withDrawer = editorUiReducer(initial, { type: 'SET_DRAWER', drawer: 'inspector' });
  const preview = editorUiReducer(withDrawer, { type: 'SET_VIEW', view: 'markdown' });
  assert.equal(preview.activeView, 'markdown');
  assert.equal(preview.activeDrawer, null);
});

test('editorUiReducer enforces single active modal and clears drawers/popovers on open', () => {
  let state = createInitialEditorUiState({
    initialStationId: 'st-1',
    initialPanelLayout: { left: true, right: true },
  });

  state = editorUiReducer(state, { type: 'SET_DRAWER', drawer: 'library' });
  state = editorUiReducer(state, { type: 'TOGGLE_POPOVER', popover: 'diagnostics' });
  assert.equal(state.activeDrawer, 'library');
  assert.equal(state.activePopover, 'diagnostics');

  // Opening a modal closes active drawer and popover
  state = editorUiReducer(state, { type: 'OPEN_MODAL', modal: { type: 'export' } });
  assert.equal(state.activeModal?.type, 'export');
  assert.equal(state.activeDrawer, null);
  assert.equal(state.activePopover, null);

  // Command palette toggle does not hijack another open modal
  state = editorUiReducer(state, { type: 'TOGGLE_COMMAND_PALETTE' });
  assert.equal(state.activeModal?.type, 'export');

  // Closing modal restores clean state and allows command palette toggle
  state = editorUiReducer(state, { type: 'CLOSE_MODAL' });
  assert.equal(state.activeModal, null);
  state = editorUiReducer(state, { type: 'TOGGLE_COMMAND_PALETTE' });
  assert.equal(state.activeModal?.type, 'command-palette');
  state = editorUiReducer(state, { type: 'TOGGLE_COMMAND_PALETTE' });
  assert.equal(state.activeModal, null);
});

test('editorUiReducer keeps station and edge selection mutually exclusive and toggles popovers cleanly', () => {
  let state = createInitialEditorUiState({
    initialStationId: 'st-1',
    initialPanelLayout: { left: true, right: true },
  });

  state = editorUiReducer(state, { type: 'SELECT_EDGE', edgeId: 'edge-1' });
  assert.equal(state.selectedEdgeId, 'edge-1');
  assert.equal(state.selectedStationId, null);

  state = editorUiReducer(state, { type: 'SELECT_STATION', stationId: 'st-2' });
  assert.equal(state.selectedStationId, 'st-2');
  assert.equal(state.selectedEdgeId, null);

  state = editorUiReducer(state, { type: 'TOGGLE_POPOVER', popover: 'diagnostics' });
  assert.equal(state.activePopover, 'diagnostics');
  state = editorUiReducer(state, { type: 'TOGGLE_POPOVER', popover: 'shortcuts' });
  assert.equal(state.activePopover, 'shortcuts');
  state = editorUiReducer(state, { type: 'TOGGLE_POPOVER', popover: 'shortcuts' });
  assert.equal(state.activePopover, null);
});

test('editorUiReducer opens, switches, syncs, and closes definition editor tabs cleanly', () => {
  let state = createInitialEditorUiState({
    initialStationId: 'st-1',
    initialPanelLayout: { left: true, right: true },
  });

  state = editorUiReducer(state, { type: 'OPEN_MODAL', modal: { type: 'export' } });
  state = editorUiReducer(state, {
    type: 'OPEN_EDITOR_TAB',
    definition: {
      id: 'skill-1',
      kind: 'skill',
      name: 'OWASP Audit',
      filename: 'owasp-audit.md',
      description: 'Audit',
      content: '---\nname: owasp-audit\ndescription: Audit\n---\n',
      tags: [],
    },
    kind: 'skill',
  });

  assert.equal(state.activeModal, null);
  assert.equal(state.openEditorTabs.length, 1);
  assert.equal(state.activeEditorTabId, 'def:skill-1');

  // Navigating to Library keeps the tab open in the strip while deactivating it
  state = editorUiReducer(state, { type: 'SET_VIEW', view: 'library' });
  assert.equal(state.activeView, 'library');
  assert.equal(state.activeEditorTabId, null);
  assert.equal(state.openEditorTabs.length, 1);

  // Re-activating the tab restores focus
  state = editorUiReducer(state, { type: 'ACTIVATE_EDITOR_TAB', tabId: 'def:skill-1' });
  assert.equal(state.activeEditorTabId, 'def:skill-1');

  // Deleting the definition removes its open tab
  state = editorUiReducer(state, {
    type: 'REMOVE_EDITOR_TABS_FOR_DEFINITION',
    definitionId: 'skill-1',
  });
  assert.equal(state.openEditorTabs.length, 0);
  assert.equal(state.activeEditorTabId, null);
});

