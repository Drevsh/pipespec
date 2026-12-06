import { useWorkspace } from '../state/WorkspaceContext';
import { CommandPaletteModal } from './CommandPaletteModal';
import { DefinitionModal } from './DefinitionModal';
import { ExportModal } from './ExportModal';
import { ImportModal } from './ImportModal';
import { McpServerModal } from './McpServerModal';
import { NewWorkflowModal } from './NewWorkflowModal';
import { StationUploadReviewModal } from './StationUploadReviewModal';

export function AppModals() {
  const {
    workspace,
    state,
    ui,
    exportHarness,
    setExportHarness,
    activeWorkflowHarness,
    paletteCommands,
    touchDrag,
    openModal,
    closeModal,
    handleCreateNewWorkflow,
    handleCommitStationUploads,
    handleSaveDefinition,
    handleDeleteDefinition,
    handleSaveMcpServer,
    handleDeleteMcpServer,
    handleUpdateWorkflow,
    handleCommitImport,
    handleExecuteCommand,
    canContribute,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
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

  return (
    <>
      {modal?.type === 'new-workflow' && (
        <NewWorkflowModal
          definitions={state.definitions}
          existingWorkflows={workspace.workflows}
          initialHarness={modal.initialHarness}
          initialPresetId={modal.initialPresetId}
          initialSourceWorkflowId={modal.initialSourceWorkflowId}
          onCreate={handleCreateNewWorkflow}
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
          workflowHarness={activeWorkflowHarness}
          readOnly={defReadOnly}
          readOnlyReason={
            !canContribute
              ? 'Read-only preview. Sign in with Google to upload new definitions or edit items you contributed.'
              : 'Read-only preview. Built-in or other contributors’ shared definitions cannot be modified directly.'
          }
          onSave={handleSaveDefinition}
          onDelete={defCanDelete ? handleDeleteDefinition : undefined}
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
              : true
          }
          readOnly={mcpReadOnly}
          readOnlyReason={
            !canContribute
              ? 'Read-only preview. Sign in with Google to add new MCP servers or edit servers you contributed.'
              : 'Read-only preview. Built-in or other contributors’ shared MCP servers cannot be modified directly.'
          }
          onSave={handleSaveMcpServer}
          onDelete={mcpCanDelete ? handleDeleteMcpServer : undefined}
          onClose={closeModal}
        />
      )}

      {modal?.type === 'export' && (
        <ExportModal
          state={state}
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
          onExecute={handleExecuteCommand}
          onClose={closeModal}
        />
      )}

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
