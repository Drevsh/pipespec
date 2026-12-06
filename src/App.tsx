import { AppModals } from './components/AppModals';
import { EditorWorkspace } from './components/EditorWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LibraryManagerView } from './components/LibraryManagerView';
import { MobileBottomNav, TopBar } from './components/TopBar';
import { WorkflowMarkdownView } from './components/WorkflowMarkdownView';
import { WorkflowsView } from './components/WorkflowsView';
import { AuthProvider, useAuth } from './state/AuthContext';
import { useWorkspace, WorkspaceProvider } from './state/WorkspaceContext';

function AppShell() {
  const {
    theme,
    toggleTheme,
    exportHarness,
    setExportHarness,
    workspace,
    state,
    ui,
    dispatchUi,
    activeWorkflowHarness,
    generatedMarkdown,
    openModal,
    showNotice,
    handleUploadFiles,
    handleDeleteDefinition,
    handleDeleteMcpServer,
    handleToggleWorkflowMcp,
    handleUpdateWorkflow,
    handleSwitchWorkflow,
    handleRenameWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    handleLoadPreset,
    cloudSyncStatus,
    cloudError,
    lastSyncedAt,
    canContribute,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditWorkflow,
    canDeleteWorkflow,
    isWorkflowPublished,
    handlePublishWorkflow,
    handleReloadCatalog,
  } = useWorkspace();
  const { signInWithGoogle } = useAuth();

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        activeView={ui.activeView}
        isDark={theme === 'dark'}
        onToggleTheme={toggleTheme}
        onSelectView={(view) => dispatchUi({ type: 'SET_VIEW', view })}
        onOpenImport={() => openModal({ type: 'import' })}
        onOpenExport={() => openModal({ type: 'export' })}
        cloudSyncStatus={cloudSyncStatus}
        cloudError={cloudError}
        lastSyncedAt={lastSyncedAt}
        onPublishCurrentWorkflow={() => handlePublishWorkflow()}
        onReloadCatalog={handleReloadCatalog}
      />

      {ui.activeView === 'editor' && <EditorWorkspace />}

      {ui.activeView === 'markdown' && (
        <WorkflowMarkdownView
          workflow={state.workflow}
          harness={exportHarness}
          onChangeHarness={setExportHarness}
          generatedMarkdown={generatedMarkdown}
          resolveVariables={ui.resolveVariables}
          onToggleResolveVariables={(resolve) =>
            dispatchUi({ type: 'SET_RESOLVE_VARIABLES', resolve })
          }
          stationCount={state.stations.length}
          edgeCount={state.edges.length}
          onUpdateWorkflow={handleUpdateWorkflow}
          onOpenExport={() => openModal({ type: 'export' })}
        />
      )}

      {ui.activeView === 'library' && (
        <LibraryManagerView
          definitions={state.definitions}
          mcpServers={state.mcpServers || []}
          workflowMcpServerIds={state.workflow.mcpServerIds || []}
          activeWorkflowHarness={activeWorkflowHarness}
          canContribute={canContribute}
          canEditDefinition={canEditDefinition}
          canDeleteDefinition={canDeleteDefinition}
          canEditMcpServer={canEditMcpServer}
          canDeleteMcpServer={canDeleteMcpServer}
          onRequestSignIn={() => void signInWithGoogle()}
          onUploadFiles={handleUploadFiles}
          onCreateNew={(inferredKind) => {
            if (!canContribute) {
              showNotice('Sign in with Google to add new stations, agents, skills, or policies.');
              return;
            }
            openModal({ type: 'definition', definition: null, defaultKind: inferredKind });
          }}
          onEditDefinition={(definition) =>
            openModal({ type: 'definition', definition, defaultKind: definition.kind })
          }
          onDeleteDefinition={handleDeleteDefinition}
          onCreateMcpServer={() => {
            if (!canContribute) {
              showNotice('Sign in with Google to add a new MCP server configuration.');
              return;
            }
            openModal({ type: 'mcp', server: null });
          }}
          onEditMcpServer={(server) => openModal({ type: 'mcp', server })}
          onDeleteMcpServer={handleDeleteMcpServer}
          onToggleWorkflowMcp={handleToggleWorkflowMcp}
        />
      )}

      {ui.activeView === 'workflows' && (
        <WorkflowsView
          workspace={workspace}
          activeState={state}
          activeHarness={activeWorkflowHarness}
          canContribute={canContribute}
          canEditWorkflow={canEditWorkflow}
          canDeleteWorkflow={canDeleteWorkflow}
          isWorkflowPublished={isWorkflowPublished}
          onPublishWorkflow={handlePublishWorkflow}
          onRequestSignIn={() => void signInWithGoogle()}
          onSwitchWorkflow={(workflowId) => {
            handleSwitchWorkflow(workflowId);
            dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          }}
          onRenameWorkflow={handleRenameWorkflow}
          onDuplicateWorkflow={handleDuplicateWorkflow}
          onDeleteWorkflow={handleDeleteWorkflow}
          onLoadPreset={handleLoadPreset}
          onOpenNewWorkflow={(opts) =>
            openModal({
              type: 'new-workflow',
              initialHarness: opts?.initialHarness ?? activeWorkflowHarness,
              initialPresetId: opts?.initialPresetId ?? 'blank',
              initialSourceWorkflowId: opts?.initialSourceWorkflowId,
            })
          }
          onOpenImport={() => openModal({ type: 'import' })}
          onNotify={showNotice}
        />
      )}

      <MobileBottomNav
        activeView={ui.activeView}
        onSelectView={(view) => dispatchUi({ type: 'SET_VIEW', view })}
      />

      <AppModals />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <AppShell />
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
