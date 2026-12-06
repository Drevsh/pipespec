import { AppModals } from './components/AppModals';
import { EditorWorkspace } from './components/EditorWorkspace';
import { LibraryManagerView } from './components/LibraryManagerView';
import { TemplatesView } from './components/TemplatesView';
import { MobileBottomNav, TopBar } from './components/TopBar';
import { WorkflowMarkdownView } from './components/WorkflowMarkdownView';
import { useWorkspace, WorkspaceProvider } from './state/WorkspaceContext';

function AppShell() {
  const {
    theme,
    toggleTheme,
    exportHarness,
    setExportHarness,
    state,
    ui,
    dispatchUi,
    activeWorkflowHarness,
    generatedMarkdown,
    openModal,
    handleUploadFiles,
    handleDeleteDefinition,
    handleDeleteMcpServer,
    handleToggleWorkflowMcp,
    handleUpdateWorkflow,
    handleLoadPreset,
  } = useWorkspace();

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        activeView={ui.activeView}
        isDark={theme === 'dark'}
        onToggleTheme={toggleTheme}
        onSelectView={(view) => dispatchUi({ type: 'SET_VIEW', view })}
        onOpenImport={() => openModal({ type: 'import' })}
        onOpenExport={() => openModal({ type: 'export' })}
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
          onUploadFiles={handleUploadFiles}
          onCreateNew={(inferredKind) =>
            openModal({ type: 'definition', definition: null, defaultKind: inferredKind })
          }
          onEditDefinition={(definition) =>
            openModal({ type: 'definition', definition, defaultKind: definition.kind })
          }
          onDeleteDefinition={handleDeleteDefinition}
          onCreateMcpServer={() => openModal({ type: 'mcp', server: null })}
          onEditMcpServer={(server) => openModal({ type: 'mcp', server })}
          onDeleteMcpServer={handleDeleteMcpServer}
          onToggleWorkflowMcp={handleToggleWorkflowMcp}
        />
      )}

      {ui.activeView === 'templates' && (
        <TemplatesView
          activeHarness={activeWorkflowHarness}
          onLoadPreset={handleLoadPreset}
          onOpenNewWorkflow={(
            initialPresetId = 'blank',
            initialHarness = activeWorkflowHarness,
          ) =>
            openModal({
              type: 'new-workflow',
              initialHarness,
              initialPresetId,
            })
          }
          onOpenImport={() => openModal({ type: 'import' })}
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
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  );
}
