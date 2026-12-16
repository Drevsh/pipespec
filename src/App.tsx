import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppModals } from './components/AppModals';
import { EditorWorkspace } from './components/EditorWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MobileBottomNav, TopBar, type WorkspaceView } from './components/TopBar';
import {
  isTabEditableKind,
  type OpenEditorTab,
} from './features/definitionEditors/editorTabs';
import { OpenEditorTabsBar } from './features/definitionEditors/OpenEditorTabsBar';
import { AuthProvider, useAuth } from './state/AuthContext';
import type { WorkspacePage } from './state/uiReducer';
import { useWorkspace, WorkspaceProvider } from './state/WorkspaceContext';
import {
  readCollectionQueryParam,
  stripCollectionQueryParam,
} from './utils/collectionLink';
import { clearTourSeen, readTourSeen, saveTourSeen } from './utils/tourStorage';

const DefinitionEditorWorkspace = lazy(() =>
  import('./features/definitionEditors/DefinitionEditorWorkspace').then((m) => ({
    default: m.DefinitionEditorWorkspace,
  })),
);

const EditorTour = lazy(() =>
  import('./components/EditorTour').then((m) => ({ default: m.EditorTour })),
);
const LibraryManagerView = lazy(() =>
  import('./components/LibraryManagerView').then((m) => ({ default: m.LibraryManagerView })),
);
const WorkflowMarkdownView = lazy(() =>
  import('./components/WorkflowMarkdownView').then((m) => ({ default: m.WorkflowMarkdownView })),
);
const WorkflowsView = lazy(() =>
  import('./components/WorkflowsView').then((m) => ({ default: m.WorkflowsView })),
);
const ApiSyncSettings = lazy(() =>
  import('./features/apiKeys/ApiSyncSettings').then((m) => ({ default: m.ApiSyncSettings })),
);
const GeneralSettings = lazy(() =>
  import('./features/settings/GeneralSettings').then((m) => ({
    default: m.GeneralSettings,
  })),
);
const NetworkPolicySettings = lazy(() =>
  import('./features/security/NetworkPolicySettings').then((m) => ({
    default: m.NetworkPolicySettings,
  })),
);
const SkillCatalogSettings = lazy(() =>
  import('./features/skillCatalog/SkillCatalogSettings').then((m) => ({
    default: m.SkillCatalogSettings,
  })),
);

function ViewLoadingFallback() {
  return (
    <div
      role="status"
      className="flex-1 flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400"
    >
      Loading view…
    </div>
  );
}

function AppShell() {
  const {
    theme,
    setThemeMode,
    toggleTheme,
    userPreferences,
    updateUserPreferences,
    resetLocalPreferences,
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
    openDefinitionEditor,
    activateEditorTab,
    closeEditorTab,
    showNotice,
    skillUploadError,
    clearSkillUploadError,
    handleUploadFiles,
    handleImportCatalogSkills,
    handleDropBinaryFiles,
    handleDeleteDefinition,
    handleDeleteMcpServer,
    handleDeleteBinaryFile,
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
  const { user, requestSignIn } = useAuth();
  const [settingsTab, setSettingsTab] = useState<'general' | 'security' | 'skills' | 'api'>('general');
  const [tourOpen, setTourOpen] = useState(false);
  const [hasSeenTour, setHasSeenTour] = useState(readTourSeen);
  const handleResetLocalPreferences = useCallback(() => {
    resetLocalPreferences();
    clearTourSeen();
    setHasSeenTour(false);
    showNotice('Reset local preferences and editor tour');
  }, [resetLocalPreferences, showNotice]);
  const workspaceDirtyRef = useRef(false);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);
  const handleWorkspaceDirtyChange = useCallback((dirty: boolean) => {
    workspaceDirtyRef.current = dirty;
  }, []);
  const runWithUnsavedGuard = useCallback((action: () => void) => {
    if (workspaceDirtyRef.current) {
      setPendingNavAction(() => action);
      return;
    }
    action();
  }, []);
  const confirmWorkspaceNavigation = useCallback((onProceed?: () => void) => {
    if (!workspaceDirtyRef.current) return true;
    if (onProceed) {
      setPendingNavAction(() => onProceed);
    }
    return false;
  }, []);
  const handleConfirmDiscardWorkspace = useCallback(() => {
    workspaceDirtyRef.current = false;
    const action = pendingNavAction;
    setPendingNavAction(null);
    action?.();
  }, [pendingNavAction]);
  const [pendingCloseTabs, setPendingCloseTabs] = useState<OpenEditorTab[]>([]);
  const handleRequestCloseTab = useCallback(
    (tab: OpenEditorTab) => {
      if (tab.isDirty) {
        setPendingCloseTabs([tab]);
        return;
      }
      closeEditorTab(tab.tabId);
    },
    [closeEditorTab],
  );
  const handleRequestCloseMultipleTabs = useCallback(
    (targets: OpenEditorTab[]) => {
      const cleanTabs = targets.filter((t) => !t.isDirty);
      const dirtyTabs = targets.filter((t) => t.isDirty);
      cleanTabs.forEach((t) => closeEditorTab(t.tabId));
      if (dirtyTabs.length > 0) {
        setPendingCloseTabs(dirtyTabs);
      }
    },
    [closeEditorTab],
  );
  const handleRequestCloseOtherTabs = useCallback(
    (keepTabId: string) => {
      handleRequestCloseMultipleTabs(ui.openEditorTabs.filter((t) => t.tabId !== keepTabId));
    },
    [ui.openEditorTabs, handleRequestCloseMultipleTabs],
  );
  const handleRequestCloseAllTabs = useCallback(() => {
    handleRequestCloseMultipleTabs(ui.openEditorTabs);
  }, [ui.openEditorTabs, handleRequestCloseMultipleTabs]);
  const handleConfirmDiscardTabs = useCallback(() => {
    if (pendingCloseTabs.length === 0) return;
    pendingCloseTabs.forEach((tab) => closeEditorTab(tab.tabId));
    setPendingCloseTabs([]);
  }, [pendingCloseTabs, closeEditorTab]);

  const handleSelectView = useCallback((view: WorkspaceView) => {
    if (view === 'workspaces') {
      if (
        ui.activeView === 'workspaces' &&
        ui.workspacePage.kind === 'list' &&
        ui.activeEditorTabId === null
      ) {
        return;
      }
      runWithUnsavedGuard(() => {
        dispatchUi({ type: 'SET_WORKSPACE_PAGE', page: { kind: 'list' } });
      });
      return;
    }
    if (view === ui.activeView && ui.activeEditorTabId === null) return;
    runWithUnsavedGuard(() => {
      dispatchUi({ type: 'SET_VIEW', view });
    });
  }, [ui.activeView, ui.workspacePage, ui.activeEditorTabId, runWithUnsavedGuard, dispatchUi]);
  const handleWorkspacePageChange = useCallback((page: WorkspacePage) => {
    runWithUnsavedGuard(() => {
      dispatchUi({ type: 'SET_WORKSPACE_PAGE', page });
    });
  }, [runWithUnsavedGuard, dispatchUi]);
  const handleOpenTour = useCallback(() => {
    if (ui.activeView !== 'editor' || ui.activeEditorTabId !== null) {
      runWithUnsavedGuard(() => {
        dispatchUi({ type: 'SET_VIEW', view: 'editor' });
        setTourOpen(true);
      });
      return;
    }
    setTourOpen(true);
  }, [ui.activeView, ui.activeEditorTabId, runWithUnsavedGuard, dispatchUi]);
  const handleCloseTour = useCallback(() => {
    saveTourSeen();
    setHasSeenTour(true);
    setTourOpen(false);
  }, []);

  const [pendingCollectionParam, setPendingCollectionParam] = useState<string | null>(() =>
    readCollectionQueryParam(window.location.search),
  );

  // Existing workspace share links retain their collection query parameter.
  useEffect(() => {
    if (pendingCollectionParam) {
      dispatchUi({ type: 'SET_VIEW', view: 'workspaces' });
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

  const [pendingEditParam, setPendingEditParam] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('edit');
    } catch {
      return null;
    }
  });

  // Deep-link ?edit=<definitionId> directly into its dedicated editor tab once loaded
  useEffect(() => {
    if (!pendingEditParam) return;
    const match = state.definitions.find((def) => def.id === pendingEditParam);
    if (!match || !isTabEditableKind(match.kind)) return;
    openDefinitionEditor(match, match.kind);
    setPendingEditParam(null);
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete('edit');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // ignore history update errors
    }
  }, [pendingEditParam, state.definitions, openDefinitionEditor]);

  const hasActiveEditorTab = ui.activeEditorTabId !== null;

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        activeView={ui.activeView}
        hasActiveEditorTab={hasActiveEditorTab}
        isDark={theme === 'dark'}
        onToggleTheme={toggleTheme}
        onSelectView={handleSelectView}
        onOpenImport={() => openModal({ type: 'import' })}
        onOpenExport={() => openModal({ type: 'export' })}
        onOpenTour={handleOpenTour}
        hasSeenTour={hasSeenTour}
        cloudSyncStatus={cloudSyncStatus}
        cloudError={cloudError}
        lastSyncedAt={lastSyncedAt}
        onPublishCurrentWorkflow={() => handlePublishWorkflow()}
        onReloadCatalog={handleReloadCatalog}
      />

      <OpenEditorTabsBar
        activeView={ui.activeView}
        tabs={ui.openEditorTabs}
        activeTabId={ui.activeEditorTabId}
        onSelectWorkspaceView={() => activateEditorTab(null)}
        onSelectTab={activateEditorTab}
        onRequestCloseTab={handleRequestCloseTab}
        onRequestCloseOtherTabs={handleRequestCloseOtherTabs}
        onRequestCloseAllTabs={handleRequestCloseAllTabs}
      />

      {ui.openEditorTabs.length > 0 && (
        <Suspense fallback={hasActiveEditorTab ? <ViewLoadingFallback /> : null}>
          <DefinitionEditorWorkspace onRequestCloseTab={handleRequestCloseTab} />
        </Suspense>
      )}

      <div
        className={
          hasActiveEditorTab
            ? 'hidden'
            : 'flex-1 min-h-0 flex flex-col overflow-hidden'
        }
      >
      {ui.activeView === 'editor' && <EditorWorkspace />}

      {ui.activeView === 'security' && (
        <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
            <nav className="flex gap-2 border-b border-slate-200 dark:border-slate-700 overflow-x-auto" aria-label="Settings sections">
              <button
                type="button"
                data-testid="settings-tab-general"
                aria-pressed={settingsTab === 'general'}
                onClick={() => setSettingsTab('general')}
                className={`px-3 py-2 text-sm font-medium border-b-2 whitespace-nowrap ${settingsTab === 'general' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}
              >
                General
              </button>
              <button
                type="button"
                data-testid="settings-tab-security"
                aria-pressed={settingsTab === 'security'}
                onClick={() => setSettingsTab('security')}
                className={`px-3 py-2 text-sm font-medium border-b-2 whitespace-nowrap ${settingsTab === 'security' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}
              >
                Security
              </button>
              <button
                type="button"
                data-testid="settings-tab-skills"
                aria-pressed={settingsTab === 'skills'}
                onClick={() => setSettingsTab('skills')}
                className={`px-3 py-2 text-sm font-medium border-b-2 whitespace-nowrap ${settingsTab === 'skills' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}
              >
                Skills catalog
              </button>
              <button
                type="button"
                data-testid="settings-tab-api"
                aria-pressed={settingsTab === 'api'}
                onClick={() => setSettingsTab('api')}
                className={`px-3 py-2 text-sm font-medium border-b-2 whitespace-nowrap ${settingsTab === 'api' ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}
              >
                API &amp; Sync
              </button>
            </nav>
            <Suspense fallback={<ViewLoadingFallback />}>
              {settingsTab === 'general' ? (
                <GeneralSettings
                  preferences={userPreferences}
                  resolvedTheme={theme}
                  hasSeenTour={hasSeenTour}
                  onChangeThemeMode={setThemeMode}
                  onChangeDefaultHarness={(defaultTargetHarness) =>
                    updateUserPreferences({ defaultTargetHarness })
                  }
                  onChangeCanvasDefaults={(canvasDefaults) =>
                    updateUserPreferences({ canvasDefaults })
                  }
                  onResetLocalPreferences={handleResetLocalPreferences}
                  onStartTour={handleOpenTour}
                />
              ) : settingsTab === 'security' ? (
                <NetworkPolicySettings policy={sharedNetworkPolicy} onChange={updateSharedNetworkPolicy} />
              ) : settingsTab === 'skills' ? (
                <SkillCatalogSettings userId={user?.uid ?? null} canContribute={canContribute} onImport={handleImportCatalogSkills} />
              ) : (
                <ApiSyncSettings
                  canContribute={canContribute}
                  onRequestSignIn={() => void requestSignIn()}
                />
              )}
            </Suspense>
          </div>
        </main>
      )}

      {ui.activeView === 'markdown' && (
        <Suspense fallback={<ViewLoadingFallback />}>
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
        </Suspense>
      )}

      {ui.activeView === 'library' && (
        <Suspense fallback={<ViewLoadingFallback />}>
          <LibraryManagerView
            definitions={state.definitions}
            mcpServers={state.mcpServers || []}
            binaryFiles={state.binaryFiles || []}
            activeWorkflowHarness={activeWorkflowHarness}
            canContribute={canContribute}
            canEditDefinition={canEditDefinition}
            canDeleteDefinition={canDeleteDefinition}
            canEditMcpServer={canEditMcpServer}
            canDeleteMcpServer={canDeleteMcpServer}
            canEditBinaryFile={canEditBinaryFile}
            canDeleteBinaryFile={canDeleteBinaryFile}
            onRequestSignIn={() => void requestSignIn()}
            skillUploadError={skillUploadError}
            onDismissSkillUploadError={clearSkillUploadError}
            onUploadFiles={handleUploadFiles}
            onCreateNew={(inferredKind) => {
              if (!canContribute) {
                showNotice('Sign in as admin to add new stations, agents, skills, or policies.');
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
                showNotice('Sign in as admin to add a new MCP server configuration.');
                return;
              }
              openModal({ type: 'mcp', server: null });
            }}
            onEditMcpServer={(server) => openModal({ type: 'mcp', server })}
            onDeleteMcpServer={handleDeleteMcpServer}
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
          />
        </Suspense>
      )}

      {(ui.activeView === 'workflows' || ui.activeView === 'workspaces') && (
        <Suspense fallback={<ViewLoadingFallback />}>
          <WorkflowsView
            viewMode={ui.activeView}
            workspacePage={ui.workspacePage}
            onWorkspacePageChange={handleWorkspacePageChange}
            onWorkspaceDirtyChange={handleWorkspaceDirtyChange}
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
            onRequestSignIn={() => void requestSignIn()}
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
                initialHarness: opts?.initialHarness ?? userPreferences.defaultTargetHarness,
                initialPresetId: opts?.initialPresetId ?? 'blank',
                initialSourceWorkflowId: opts?.initialSourceWorkflowId,
                workspaceId: opts?.workspaceId,
              })
            }
            onOpenImport={() => openModal({ type: 'import' })}
            onNotify={showNotice}
            onCreateMcpServer={() => openModal({ type: 'mcp', server: null })}
            onUploadFile={() => openModal({ type: 'binary-file', file: null, initialSelectedFile: null })}
          />
        </Suspense>
      )}

      </div>

      <MobileBottomNav
        activeView={ui.activeView}
        hasActiveEditorTab={hasActiveEditorTab}
        onSelectView={handleSelectView}
      />

      <AppModals onBeforeNavigate={confirmWorkspaceNavigation} />

      {tourOpen && (
        <Suspense fallback={null}>
          <EditorTour activeView={ui.activeView} activeModal={ui.activeModal} activeDrawer={ui.activeDrawer} onClose={handleCloseTour} />
        </Suspense>
      )}

      {pendingNavAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-workspace-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h2
                id="discard-workspace-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Discard unsaved workspace changes?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                You have unsaved edits in the Workspace editor. Leaving now will discard them.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNavAction(null)}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscardWorkspace}
                className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Discard &amp; Leave
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingCloseTabs.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-editor-tab-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h2
                id="discard-editor-tab-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Discard unsaved changes?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {pendingCloseTabs.length === 1
                  ? `“${pendingCloseTabs[0].title}” has unsaved edits. Closing this tab will discard them.`
                  : `${pendingCloseTabs.length} open tabs have unsaved edits. Closing them will discard those changes.`}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCloseTabs([])}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscardTabs}
                className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {pendingCloseTabs.length === 1 ? 'Discard & Close' : `Discard & Close (${pendingCloseTabs.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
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
