import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  buildPaletteCommands,
  filterPaletteCommands,
  scoreCommandMatch,
} from './commandPalette';
import {
  addWorkflowToWorkspace,
  createInitialWorkspace,
} from './workspaceStore';

test('buildPaletteCommands filters assignable agents and skills strictly by active harness', () => {
  const ocState = createInitialPipelineState('opencode');
  const ws = createInitialWorkspace(ocState);
  const selectedStation = ocState.stations[0];

  const commands = buildPaletteCommands({
    definitions: ocState.definitions,
    targetHarness: 'opencode',
    selectedStation,
    workflows: ws.workflows,
    activeWorkflowId: ws.activeWorkflowId,
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    leftSidebarOpen: true,
    rightSidebarOpen: true,
    isDark: false,
    snapToGridEnabled: true,
  });

  const assignCommands = commands.filter((c) => c.group === 'assign');
  assert.ok(assignCommands.length > 0);
  // OpenCode workflow should NOT expose Claude-only subagents like "Senior Engineer"
  assert.equal(
    assignCommands.some((c) => c.label.includes('Senior Engineer')),
    false,
  );
  // Already-assigned Systems Architect should show Remove action
  const archCmd = assignCommands.find((c) => c.label.includes('Systems Architect'));
  assert.ok(archCmd);
  assert.ok(archCmd.label.startsWith('Remove '));
  assert.equal(archCmd.action.type, 'toggle-station-def');
  if (archCmd.action.type === 'toggle-station-def') {
    assert.equal(archCmd.action.assigned, true);
  }
});

test('buildPaletteCommands includes workflow switcher commands for non-active workflows and respects undo/redo state', () => {
  const ocState = createInitialPipelineState('opencode');
  const claudeState = createInitialPipelineState('github-claude');
  claudeState.workflow.title = 'Claude Release Flow';

  const ws0 = createInitialWorkspace(ocState);
  const { workspace: ws1 } = addWorkflowToWorkspace(ws0, claudeState);

  const commands = buildPaletteCommands({
    definitions: claudeState.definitions,
    targetHarness: 'github-claude',
    selectedStation: null,
    workflows: ws1.workflows,
    activeWorkflowId: ws1.activeWorkflowId,
    canUndo: true,
    canRedo: false,
    undoLabel: 'Move station',
    redoLabel: null,
    leftSidebarOpen: false,
    rightSidebarOpen: true,
    isDark: true,
    snapToGridEnabled: false,
  });

  assert.equal(commands.some((c) => c.group === 'assign'), false);
  assert.equal(
    commands.some((c) => c.group === 'workflows' && c.label.includes(ocState.workflow.title)),
    true,
  );
  assert.equal(
    commands.some((c) => c.id === 'canvas-undo' && c.label === 'Undo: Move station'),
    true,
  );
  assert.equal(commands.some((c) => c.id === 'canvas-redo'), false);
  assert.equal(
    commands.some((c) => c.id === 'canvas-toggle-left' && c.label.startsWith('Expand')),
    true,
  );
});

test('filterPaletteCommands ranks direct matches above fuzzy matches and returns empty on non-match', () => {
  const ocState = createInitialPipelineState('opencode');
  const ws = createInitialWorkspace(ocState);
  const commands = buildPaletteCommands({
    definitions: ocState.definitions,
    targetHarness: 'opencode',
    selectedStation: ocState.stations[0],
    workflows: ws.workflows,
    activeWorkflowId: ws.activeWorkflowId,
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    leftSidebarOpen: true,
    rightSidebarOpen: true,
    isDark: false,
    snapToGridEnabled: true,
  });

  const placeMatches = filterPaletteCommands(commands, 'source discovery');
  assert.ok(placeMatches.length >= 1);
  assert.equal(placeMatches[0].action.type, 'place-station');
  assert.ok(placeMatches[0].label.includes('Source Discovery'));

  const directScore = scoreCommandMatch(placeMatches[0], 'place');
  const fuzzyScore = scoreCommandMatch(placeMatches[0], 'plcst');
  assert.ok(directScore !== null && fuzzyScore !== null && directScore > fuzzyScore);

  const none = filterPaletteCommands(commands, 'zzzznonexistentxyz');
  assert.equal(none.length, 0);
});
