import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState } from '../data/starterLibrary';
import { useLibraryHandlers, type UseLibraryHandlersDeps } from './useLibraryHandlers';

test('saving MCP servers leaves existing workflow assignments unchanged', async () => {
  let state = createInitialPipelineState();
  state = {
    ...state,
    workflow: { ...state.workflow, mcpServerIds: ['assigned'] },
  };
  const deps: UseLibraryHandlersDeps = {
    state,
    activeWorkflowId: 'workflow',
    selectedStation: null,
    dropContextRef: { current: { workflowId: 'workflow', stations: [] } },
    canContribute: true,
    canEditDefinition: () => true,
    canDeleteDefinition: () => true,
    canEditMcpServer: () => true,
    canDeleteMcpServer: () => true,
    canEditBinaryFile: () => true,
    canDeleteBinaryFile: () => true,
    persistDefinition: async () => true,
    persistDefinitionsBatch: async () => true,
    persistCatalogSkills: async () => null,
    removeDefinition: async () => true,
    persistMcpServer: async () => true,
    removeMcpServer: async () => true,
    uploadAndPersistBinaryFile: async () => null,
    persistBinaryFileMetadata: async () => true,
    removeBinaryFile: async () => true,
    commitState: (update) => { state = update(state); },
    openModal: () => {},
    closeModal: () => {},
    showNotice: () => {},
  };
  let save: ReturnType<typeof useLibraryHandlers>['handleSaveMcpServer'] | undefined;
  function Harness() {
    save = useLibraryHandlers(deps).handleSaveMcpServer;
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  assert.ok(save);

  for (const [id, isNew] of [['new', true], ['assigned', false], ['unassigned', false]] as const) {
    save({ id, name: id, key: id, description: '' }, isNew);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(state.workflow.mcpServerIds, ['assigned']);
    assert.ok(state.mcpServers?.some((server) => server.id === id));
  }
});
