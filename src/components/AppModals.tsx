import { lazy, Suspense } from 'react';
import { isTabEditableKind } from '../features/definitionEditors/editorTabs';
import { useAuth } from '../state/AuthContext';
import { useWorkspace } from '../state/WorkspaceContext';

const BinaryFileModal = lazy(() =>
  import('./BinaryFileModal').then((m) => ({ default: m.BinaryFileModal })),
);
const CommandPaletteModal = lazy(() =>
  import('./CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })),
);
const DefinitionModal = lazy(() =>
  import('./DefinitionModal').then((m) => ({ default: m.DefinitionModal })),
);
const ExportModal = lazy(() =>
  import('./ExportModal').then((m) => ({ default: m.ExportModal })),
);
const ImportModal = lazy(() =>
  import('./ImportModal').then((m) => ({ default: m.ImportModal })),
);
const McpServerModal = lazy(() =>
  import('./McpServerModal').then((m) => ({ default: m.McpServerModal })),
);
const NewWorkflowModal = lazy(() =>
  import('./NewWorkflowModal').then((m) => ({ default: m.NewWorkflowModal })),
);
const StationUploadReviewModal = lazy(() =>
  import('./StationUploadReviewModal').then((m) => ({ default: m.StationUploadReviewModal })),
);

export function AppModals({
  onBeforeNavigate,
}: {
  onBeforeNavigate: (onProceed?: () => void) => boolean;
}) {
  const { requestSignIn } = useAuth();
  const {
    workspace,
    state,
    exportState,
    ui,
    exportHarness,
    setExportHarness,
    activeWorkflowHarness,
    selectedStation,
    paletteCommands,
    touchDrag,
    openModal,
    closeModal,
    openDefinitionEditor,
    handleCreateNewWorkflow,
    handleLoadPreset,
    handleCommitStationUploads,
    handleSaveDefinition,
    handleDeleteDefinition,
    handleSaveMcpServer,
    handleDeleteMcpServer,
    handleUploadBinaryFile,
    handleUploadFileForSkill,
    handleUpdateBinaryFile,
    handleDeleteBinaryFile,
    handleUpdateWorkflow,
    handleCommitImport,
    handleExecuteCommand,
    canContribute,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    isWorkflowPublished,
  } = useWorkspace();

  const modal = ui.activeModal;

  const defReadOnly =
    modal?.type === 'definition' &&
    Boolean(modal.definition) &&
    !canEditDefinition(modal.definition!.id);
  const defCanDelete =
    modal?.type === 'definition' &&
    Boolean(modal.definition) &&
    canDeleteDefinition(modal.definition!.id);

  const mcpReadOnly =
    modal?.type === 'mcp' &&
    Boolean(modal.server) &&
    !canEditMcpServer(modal.server!.id);
  const mcpCanDelete =
    modal?.type === 'mcp' &&
    Boolean(modal.server) &&
    canDeleteMcpServer(modal.server!.id);

  const fileReadOnly =
    modal?.type === 'binary-file' &&
    Boolean(modal.file) &&
    !canEditBinaryFile(modal.file!.id);
  const fileCanDelete =
    modal?.type === 'binary-file' &&
    Boolean(modal.file) &&
    canDeleteBinaryFile(modal.file!.id);

  return (
    <>
      <Suspense fallback={null}>
      {modal?.type === 'new-workflow' && (
        <NewWorkflowModal
          definitions={state.definitions}
          existingWorkflows={workspace.workflows}
          initialHarness={modal.initialHarness}
          initialPresetId={modal.initialPresetId}
          initialSourceWorkflowId={modal.initialSourceWorkflowId}
          onCreate={(input) => handleCreateNewWorkflow({ ...input, workspaceId: modal.workspaceId })}
          onLoadPreset={modal.workspaceId ? undefined : handleLoadPreset}
          onClose={closeModal}
        />
      )}


      {modal?.type === 'station-upload-review' && (
        <StationUploadReviewModal
          initialDrafts={modal.drafts}
          onCommit={handleCommitStationUploads}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'definition' && (
        <DefinitionModal
          initialDefinition={modal.definition}
          defaultKind={modal.defaultKind}
          initialMarkdownView={modal.initialMarkdownView}
          previewOnly={modal.previewOnly}
          workflowHarness={activeWorkflowHarness}
          binaryFiles={state.binaryFiles || []}
          onUploadBinaryFileForSkill={canContribute ? handleUploadFileForSkill : undefined}
          readOnly={defReadOnly}
          readOnlyReason={
            !canContribute
              ? 'Read-only — sign in to edit your own items.'
              : 'Read-only — only the contributor can edit this item.'
          }
          onSave={(def, isNew) => {
            void handleSaveDefinition(def, isNew);
          }}
          onDelete={defCanDelete ? handleDeleteDefinition : undefined}
          onOpenInEditor={
            modal.previewOnly &&
            modal.definition &&
            isTabEditableKind(modal.definition.kind)
              ? () => {
                  const def = modal.definition!;
                  if (isTabEditableKind(def.kind)) {
                    openDefinitionEditor(def, def.kind);
                  }
                }
              : undefined
          }
          onClose={closeModal}
        />
      )}

      {modal?.type === 'mcp' && (
        <McpServerModal
          initialServer={modal.server}
          initialTab={modal.initialTab}
          activeWorkflowHarness={activeWorkflowHarness}
          existingServers={state.mcpServers || []}
          initiallyAssignedToWorkflow={
            modal.server
              ? (state.workflow.mcpServerIds || []).includes(modal.server.id)
              : false
          }
          readOnly={mcpReadOnly}
          readOnlyReason={
            !canContribute
              ? 'Read-only — sign in to edit your own items.'
              : 'Read-only — only the contributor can edit this item.'
          }
          onSave={handleSaveMcpServer}
          onDelete={mcpCanDelete ? handleDeleteMcpServer : undefined}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'binary-file' && (
        <BinaryFileModal
          initialFile={modal.file}
          initialSelectedFile={modal.initialSelectedFile ?? null}
          selectedStationLabel={selectedStation?.label ?? null}
          defaultAssignToWorkflow={modal.defaultAssignToWorkflow ?? false}
          defaultAssignToSelectedStation={modal.defaultAssignToSelectedStation ?? false}
          canContribute={canContribute}
          readOnly={fileReadOnly}
          readOnlyReason={
            !canContribute
              ? 'Read-only — sign in to edit your own uploaded files.'
              : 'Read-only — only the contributor who uploaded this file can edit it.'
          }
          onRequestSignIn={() => void requestSignIn()}
          onUpload={handleUploadBinaryFile}
          onUpdate={handleUpdateBinaryFile}
          onDelete={fileCanDelete ? handleDeleteBinaryFile : undefined}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'export' && (
        <ExportModal
          state={exportState}
          workflowId={workspace.activeWorkflowId}
          isPublished={isWorkflowPublished(workspace.activeWorkflowId)}
          harness={exportHarness}
          onChangeHarness={setExportHarness}
          onToggleInlineDefinitions={(inline) =>
            handleUpdateWorkflow({ inlineDefinitions: inline })
          }
          onReviewDefinition={(definitionId) => {
            const def = state.definitions.find((d) => d.id === definitionId);
            if (def) {
              openModal({ type: 'definition', definition: def, defaultKind: def.kind });
            } else {
              closeModal();
            }
          }}
          onReviewMcpServer={(serverId, preferredTab) => {
            const srv = (state.mcpServers || []).find((s) => s.id === serverId);
            if (srv) {
              openModal({ type: 'mcp', server: srv, initialTab: preferredTab });
            } else {
              closeModal();
            }
          }}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'import' && (
        <ImportModal
          activeHarness={activeWorkflowHarness}
          onCommitImport={handleCommitImport}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'command-palette' && (
        <CommandPaletteModal
          commands={paletteCommands}
          onExecute={(action) => {
            const leavingPage = action.type === 'navigate'
              ? action.view !== ui.activeView || (action.view === 'workspaces' && ui.workspacePage.kind !== 'list')
              : ['switch-workflow', 'place-station', 'toggle-station-def', 'auto-layout', 'fit-view'].includes(action.type);
            if (leavingPage && !onBeforeNavigate(() => handleExecuteCommand(action))) return;
            handleExecuteCommand(action);
          }}
          onClose={closeModal}
        />
      )}
      </Suspense>

      {/* Touch drag preview ghost */}
      {touchDrag && (
        <div
          style={{
            transform: `translate(${touchDrag.x + 12}px, ${touchDrag.y - 20}px)`,
          }}
          className="fixed top-0 left-0 z-50 pointer-events-none px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white dark:text-slate-100 text-xs font-semibold shadow-lg"
        >
          {touchDrag.def.name}
        </div>
      )}

      {/* Quiet transient feedback toast */}
      {ui.notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-5 right-4 md:right-5 z-50 px-3.5 py-2 bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white dark:text-slate-100 text-xs font-medium rounded-md shadow-lg max-w-[calc(100vw-2rem)]"
        >
          {ui.notice}
        </div>
      )}
    </>
  );
}
