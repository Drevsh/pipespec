import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState } from '../data/starterLibrary';
import type { PipelineState } from '../types/pipeline';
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
    persistBinaryFileMetadata: async (asset) => asset,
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

test('handleUpdateBinaryFile replaces binary file content in state and rejects oversized files', async () => {
  const existingFile = {
    id: 'file-spec-1',
    name: 'Checkout Spec',
    filename: 'spec-v1.pdf',
    description: 'Original',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    storagePath: 'cloudsql://binary_files/file-spec-1',
    downloadUrl: '/api/binary-files/file-spec-1/content',
    tags: ['spec'],
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  let state: PipelineState = {
    ...createInitialPipelineState(),
    binaryFiles: [existingFile],
  };

  const calls: Array<{ id: string; hasReplacement: boolean; filename?: string }> = [];
  const notices: string[] = [];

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
    persistBinaryFileMetadata: async (asset, replacementFile) => {
      calls.push({
        id: asset.id,
        hasReplacement: Boolean(replacementFile),
        filename: replacementFile?.name,
      });
      return replacementFile
        ? {
            ...asset,
            filename: replacementFile.name,
            sizeBytes: replacementFile.size,
            mimeType: replacementFile.type || 'application/octet-stream',
            updatedAt: '2026-12-18T12:00:00.000Z',
          }
        : asset;
    },
    removeBinaryFile: async () => true,
    commitState: (update) => {
      state = update(state);
    },
    openModal: () => {},
    closeModal: () => {},
    showNotice: (msg) => {
      notices.push(msg);
    },
  };

  let updateBinaryFile: ReturnType<typeof useLibraryHandlers>['handleUpdateBinaryFile'] | undefined;
  function Harness() {
    updateBinaryFile = useLibraryHandlers(deps).handleUpdateBinaryFile;
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  assert.ok(updateBinaryFile);

  const replacement = new File(['updated bytes'], 'spec-v2.json', { type: 'application/json' });
  const ok = await updateBinaryFile(
    { ...existingFile, description: 'Updated revision' },
    replacement,
  );
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    id: 'file-spec-1',
    hasReplacement: true,
    filename: 'spec-v2.json',
  });
  assert.equal(state.binaryFiles?.[0]?.filename, 'spec-v2.json');
  assert.equal(state.binaryFiles?.[0]?.mimeType, 'application/json');
  assert.equal(state.binaryFiles?.[0]?.sizeBytes, replacement.size);
  assert.equal(state.binaryFiles?.[0]?.description, 'Updated revision');
  assert.ok(notices.at(-1)?.includes('spec-v2.json'));

  const oversized = {
    name: 'huge.bin',
    size: 11 * 1024 * 1024,
    type: 'application/octet-stream',
  } as File;
  const rejected = await updateBinaryFile(existingFile, oversized);
  assert.equal(rejected, false);
  assert.equal(calls.length, 1);
  assert.ok(notices.at(-1)?.includes('exceeds the 10 MB limit'));
});
