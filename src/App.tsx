import { useCallback, useEffect, useState } from 'react';
import { AppModals } from './components/AppModals';
import { EditorWorkspace } from './components/EditorWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LibraryManagerView } from './components/LibraryManagerView';
import { MobileBottomNav, TopBar } from './components/TopBar';
import { WorkflowMarkdownView } from './components/WorkflowMarkdownView';
import { WorkflowsView } from './components/WorkflowsView';
import { ApiSyncSettings } from './features/apiKeys/ApiSyncSettings';
import { NetworkPolicySettings } from './features/security/NetworkPolicySettings';
import { SkillCatalogSettings } from './features/skillCatalog/SkillCatalogSettings';
import { AuthProvider, useAuth } from './state/AuthContext';
import { useWorkspace, WorkspaceProvider } from './state/WorkspaceContext';
import {
  readCollectionQueryParam,
  stripCollectionQueryParam,
} from './utils/collectionLink';

function AppShell() {
  const {
    theme,
    toggleTheme,
    exportHarness,
    setExportHarness,
    workspace,
    state,
    sharedNetworkPolicy,
    updateSharedNetworkPolicy,
    ui,
    dispatchUi,
    activeWorkflowHarness,
    generatedMarkdown,
    openModal,
    showNotice,
    handleUploadFiles,
    handleImportCatalogSkills,
    handleDropBinaryFiles,
    handleDeleteDefinition,
    handleDeleteMcpServer,
    handleToggleWorkflowMcp,
    handleDeleteBinaryFile,
    handleToggleWorkflowBinaryFile,
    handleUpdateWorkflow,
    handleSwitchWorkflow,
    handleRenameWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    cloudSyncStatus,
    cloudError,
    lastSyncedAt,
    canContribute,
    workflowCollections,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    canEditWorkflow,
    canDeleteWorkflow,
    canEditCollection,
    canDeleteCollection,
    isWorkflowPublished,
    handlePublishWorkflow,
    handleSaveWorkflowCollection,
    handleAssignWorkflowsToCollection,
    handleDeleteWorkflowCollection,
    handleReloadCatalog,
  } = useWorkspace();
  const { user, signInWithGoogle } = useAuth();
  const [settingsTab, setSettingsTab] = useState<'security' | 'skills' | 'api'>('security');

  const [pendingCollectionParam, setPendingCollectionParam] = useState<string | null>(() =>
    readCollectionQueryParam(window.location.search),
  );

  // If the visitor arrived via ?collection=<slug>, jump directly to the Workflows view
  useEffect(() => {
    if (pendingCollectionParam) {
      dispatchUi({ type: 'SET_VIEW', view: 'workflows' });
    }
  }, [pendingCollectionParam, dispatchUi]);

  const handleClearCollectionParam = useCallback(() => {
    setPendingCollectionParam(null);
    const cleaned = stripCollectionQueryParam(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    window.history.replaceState(null, '', cleaned);
  }, []);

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

      {ui.activeView === 'security' && (
        <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
            <nav className="flex gap-2 border-b border-slate-200 dark:border-slate-700" aria-label="Settings sections">
              <button type="button" aria-pressed={settingsTab === 'security'}
                onClick={() => setSettingsTab('security')}
                className={`px-3 py-2 text-sm font-medium border-b-2 ${settingsTab === 'security' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent'}`}>Security</button>
              <button type="button" aria-pressed={settingsTab === 'skills'}
                onClick={() => setSettingsTab('skills')}
                className={`px-3 py-2 text-sm font-medium border-b-2 ${settingsTab === 'skills' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent'}`}>Skills catalog</button>
              <button type="button" aria-pressed={settingsTab === 'api'}
                onClick={() => setSettingsTab('api')}
                className={`px-3 py-2 text-sm font-medium border-b-2 ${settingsTab === 'api' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent'}`}>API &amp; Sync</button>
            </nav>
            {settingsTab === 'security' ? (
              <NetworkPolicySettings policy={sharedNetworkPolicy} onChange={updateSharedNetworkPolicy} />
            ) : settingsTab === 'skills' ? (
              <SkillCatalogSettings userId={user?.uid ?? null} canContribute={canContribute} onImport={handleImportCatalogSkills} />
            ) : (
              <ApiSyncSettings
                canContribute={canContribute}
                onRequestSignIn={() => void signInWithGoogle()}
              />
            )}
          </div>
        </main>
      )}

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
          binaryFiles={state.binaryFiles || []}
          workflowMcpServerIds={state.workflow.mcpServerIds || []}
          globalBinaryFileIds={state.workflow.globalBinaryFileIds || []}
          activeWorkflowHarness={activeWorkflowHarness}
          canContribute={canContribute}
          canEditDefinition={canEditDefinition}
          canDeleteDefinition={canDeleteDefinition}
          canEditMcpServer={canEditMcpServer}
          canDeleteMcpServer={canDeleteMcpServer}
          canEditBinaryFile={canEditBinaryFile}
          canDeleteBinaryFile={canDeleteBinaryFile}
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
          onUploadBinaryFile={(initialFile) =>
            openModal({
              type: 'binary-file',
              file: null,
              initialSelectedFile: initialFile ?? null,
            })
          }
          onDropBinaryFiles={(files) => void handleDropBinaryFiles(files, null)}
          onEditBinaryFile={(file) => openModal({ type: 'binary-file', file })}
          onDeleteBinaryFile={(file) => {
            void handleDeleteBinaryFile(file);
          }}
          onToggleWorkflowBinaryFile={handleToggleWorkflowBinaryFile}
        />
      )}

      {ui.activeView === 'workflows' && (
        <WorkflowsView
          workspace={workspace}
          activeState={state}
          sharedNetworkPolicy={sharedNetworkPolicy}
          activeHarness={activeWorkflowHarness}
          workflowCollections={workflowCollections}
          cloudSyncStatus={cloudSyncStatus}
          pendingCollectionParam={pendingCollectionParam}
          onClearCollectionParam={handleClearCollectionParam}
          canContribute={canContribute}
          canEditWorkflow={canEditWorkflow}
          canDeleteWorkflow={canDeleteWorkflow}
          canEditCollection={canEditCollection}
          canDeleteCollection={canDeleteCollection}
          isWorkflowPublished={isWorkflowPublished}
          onPublishWorkflow={handlePublishWorkflow}
          onSaveWorkflowCollection={handleSaveWorkflowCollection}
          onAssignWorkflowsToCollection={handleAssignWorkflowsToCollection}
          onDeleteWorkflowCollection={handleDeleteWorkflowCollection}
          onRequestSignIn={() => void signInWithGoogle()}
          onSwitchWorkflow={(workflowId) => {
            handleSwitchWorkflow(workflowId);
            dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          }}
          onRenameWorkflow={handleRenameWorkflow}
          onDuplicateWorkflow={handleDuplicateWorkflow}
          onDeleteWorkflow={handleDeleteWorkflow}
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
