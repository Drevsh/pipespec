import { PIPELINE_PRESETS } from '../data/starterLibrary';
import { useAuth } from '../state/AuthContext';
import { useWorkspace } from '../state/WorkspaceContext';
import type {
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
} from '../types/pipeline';
import { GlobalScopeBar } from './GlobalScopeBar';
import { InspectorPanel } from './InspectorPanel';
import { LibrarySidebar } from './LibrarySidebar';
import { PipelineCanvas } from './PipelineCanvas';

export function EditorWorkspace() {
  const { signInWithGoogle } = useAuth();
  const {
    theme,
    workspace,
    state,
    ui,
    dispatchUi,
    activeWorkflowHarness,
    selectedStation,
    stationUsageCounts,
    lintReport,
    generatedMarkdown,
    historyCanUndo,
    historyCanRedo,
    undoLabel,
    redoLabel,
    draggingDefinition,
    setDraggingDefinition,
    touchDrag,
    handleStartTouchDrag,
    openModal,
    toggleSnapToGrid,
    handleUndo,
    handleRedo,
    handleUploadFiles,
    handleAddStationToCanvas,
    handleDropNewStation,
    handleBeginStationDrag,
    handleMoveStation,
    handleEndStationDrag,
    handleUpdateStation,
    handleDuplicateStation,
    handleDeleteStation,
    handleAssignToStation,
    handleRemoveFromStation,
    handleToggleSelectedStationDefinition,
    handleAssignGlobal,
    handleRemoveGlobal,
    handleToggleGlobalAssignment,
    handleToggleWorkflowMcp,
    handleConnectStations,
    handleUpdateEdge,
    handleDeleteEdge,
    handleUpdateWorkflow,
    handleChangeWorkflowHarness,
    handleSwitchWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    handleExportWorkspaceBackup,
    handleImportWorkspaceBackup,
    handleAutoLayout,
    handleClearCanvas,
    handleLoadPreset,
    handleFocusLintTarget,
    showNotice,
    canContribute,
    workflowCollections,
    canEditDefinition,
    canEditMcpServer,
    canEditWorkflow,
    canEditCollection,
    isWorkflowPublished,
    handlePublishWorkflow,
    handleAssignWorkflowsToCollection,
  } = useWorkspace();

  const leftSidebarOpen = ui.panelLayout.left;
  const rightSidebarOpen = ui.panelLayout.right;

  const closeDrawer = () => dispatchUi({ type: 'SET_DRAWER', drawer: null });

  const handleGuardedCreateNew = (inferredKind: DefinitionKind) => {
    if (!canContribute) {
      showNotice('Sign in with Google to add new stations, agents, skills, or policies.');
      return;
    }
    openModal({ type: 'definition', definition: null, defaultKind: inferredKind });
  };

  const handleGuardedCreateMcpServer = () => {
    if (!canContribute) {
      showNotice('Sign in with Google to add a new MCP server configuration.');
      return;
    }
    openModal({ type: 'mcp', server: null });
  };

  const sharedLibraryProps = {
    definitions: state.definitions,
    mcpServers: state.mcpServers || [],
    workflowMcpServerIds: state.workflow.mcpServerIds || [],
    targetHarness: activeWorkflowHarness,
    globalAgentIds: state.workflow.globalAgentIds,
    globalSkillIds: state.workflow.globalSkillIds,
    workflowTemplateId: state.workflow.workflowTemplateId,
    selectedStation,
    stationUsageCounts,
    canContribute,
    canEditDefinition,
    canEditMcpServer,
    onToggleStationAssignment: handleToggleSelectedStationDefinition,
    onClearSelectedStation: () => dispatchUi({ type: 'SELECT_STATION', stationId: null }),
    onUploadFiles: handleUploadFiles,
    onCreateNew: handleGuardedCreateNew,
    onEditDefinition: (definition: MarkdownDefinition) =>
      openModal({ type: 'definition', definition, defaultKind: definition.kind }),
    onToggleGlobalAssignment: handleToggleGlobalAssignment,
    onCreateMcpServer: handleGuardedCreateMcpServer,
    onEditMcpServer: (server: McpServerConfig) =>
      openModal({ type: 'mcp', server }),
    onToggleWorkflowMcpServer: handleToggleWorkflowMcp,
    onDragStartDefinition: setDraggingDefinition,
    onDragEndDefinition: () => setDraggingDefinition(null),
    onStartTouchDrag: handleStartTouchDrag,
  };

  const sharedInspectorProps = {
    workflow: state.workflow,
    stations: state.stations,
    edges: state.edges,
    definitions: state.definitions,
    mcpServers: state.mcpServers || [],
    selectedStationId: ui.selectedStationId,
    selectedEdgeId: ui.selectedEdgeId,
    generatedMarkdown,
    resolveVariables: ui.resolveVariables,
    onToggleResolveVariables: (resolve: boolean) =>
      dispatchUi({ type: 'SET_RESOLVE_VARIABLES', resolve }),
    artifactContracts: lintReport.artifactContracts,
    onUpdateWorkflow: handleUpdateWorkflow,
    onChangeWorkflowHarness: handleChangeWorkflowHarness,
    onUpdateStation: handleUpdateStation,
    onConnectStations: handleConnectStations,
    onSelectEdge: (edgeId: string | null) =>
      dispatchUi({ type: 'SELECT_EDGE', edgeId }),
    onUpdateEdge: handleUpdateEdge,
    onEditDefinition: (definition: MarkdownDefinition) =>
      openModal({ type: 'definition', definition, defaultKind: definition.kind }),
    onToggleWorkflowMcp: handleToggleWorkflowMcp,
    onCreateMcpServer: handleGuardedCreateMcpServer,
    onEditMcpServer: (server: McpServerConfig) =>
      openModal({ type: 'mcp', server }),
  };

  const activeWorkflowPublished = isWorkflowPublished(workspace.activeWorkflowId);
  const canEditActiveWorkflow = canEditWorkflow(workspace.activeWorkflowId);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden relative">
      {/* Desktop Library Sidebar (xl+) */}
      {leftSidebarOpen && (
        <div className="hidden xl:flex h-full shrink-0">
          <LibrarySidebar
            {...sharedLibraryProps}
            onCollapseSidebar={() =>
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { left: false } })
            }
            onAddStationToCanvas={(def) => handleAddStationToCanvas(def)}
          />
        </div>
      )}

      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <GlobalScopeBar
          workflowTitle={state.workflow.title}
          targetHarness={activeWorkflowHarness}
          definitions={state.definitions}
          mcpServers={state.mcpServers || []}
          globalAgentIds={state.workflow.globalAgentIds}
          globalSkillIds={state.workflow.globalSkillIds}
          workflowMcpServerIds={state.workflow.mcpServerIds || []}
          workflowTemplateId={state.workflow.workflowTemplateId}
          workflows={workspace.workflows}
          activeWorkflowId={workspace.activeWorkflowId}
          canContribute={canContribute}
          isActiveWorkflowPublished={activeWorkflowPublished}
          canEditActiveWorkflow={canEditActiveWorkflow}
          onPublishActiveWorkflow={() => handlePublishWorkflow(workspace.activeWorkflowId)}
          onRequestSignIn={() => void signInWithGoogle()}
          workflowCollections={workflowCollections}
          canEditCollection={canEditCollection}
          onAssignWorkflowToCollection={handleAssignWorkflowsToCollection}
          onOpenNewCollectionForActive={() =>
            openModal({
              type: 'collection',
              collection: null,
              initialWorkflowIds: [workspace.activeWorkflowId],
            })
          }
          draggingDefinition={draggingDefinition}
          isTouchDropTarget={Boolean(touchDrag?.hoverGlobal)}
          onDragEndDefinition={() => setDraggingDefinition(null)}
          onAssignGlobal={handleAssignGlobal}
          onRemoveGlobal={handleRemoveGlobal}
          onToggleWorkflowMcp={handleToggleWorkflowMcp}
          onCreateMcpServer={handleGuardedCreateMcpServer}
          onOpenCommandPalette={() => openModal({ type: 'command-palette' })}
          onSelectWorkflowSettings={() => {
            dispatchUi({ type: 'CLEAR_SELECTION' });
            if (typeof window !== 'undefined' && window.innerWidth < 1280) {
              dispatchUi({ type: 'SET_DRAWER', drawer: 'inspector' });
            } else {
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: true } });
            }
          }}
          onOpenNewWorkflow={() =>
            openModal({
              type: 'new-workflow',
              initialHarness: activeWorkflowHarness,
              initialPresetId: 'blank',
            })
          }
          onSwitchWorkflow={handleSwitchWorkflow}
          onDuplicateWorkflow={handleDuplicateWorkflow}
          onDeleteWorkflow={handleDeleteWorkflow}
          onExportWorkspaceBackup={handleExportWorkspaceBackup}
          onImportWorkspaceBackup={handleImportWorkspaceBackup}
        />

        <PipelineCanvas
          stations={state.stations}
          edges={state.edges}
          definitions={state.definitions}
          selectedStationId={ui.selectedStationId}
          selectedEdgeId={ui.selectedEdgeId}
          draggingDefinition={draggingDefinition}
          touchDropTargetStationId={touchDrag?.hoverStationId || null}
          onDragEndDefinition={() => setDraggingDefinition(null)}
          onSelectStation={(stationId) =>
            dispatchUi({ type: 'SELECT_STATION', stationId })
          }
          onSelectEdge={(edgeId) => dispatchUi({ type: 'SELECT_EDGE', edgeId })}
          onBeginStationDrag={handleBeginStationDrag}
          onMoveStation={handleMoveStation}
          onEndStationDrag={handleEndStationDrag}
          onDropNewStation={handleDropNewStation}
          onAssignToStation={handleAssignToStation}
          onRemoveFromStation={handleRemoveFromStation}
          onConnectStations={handleConnectStations}
          onDeleteStation={handleDeleteStation}
          onDuplicateStation={handleDuplicateStation}
          onDeleteEdge={handleDeleteEdge}
          onOpenLibrary={() => {
            if (window.innerWidth < 1280) {
              dispatchUi({ type: 'SET_DRAWER', drawer: 'library' });
            } else {
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { left: true } });
            }
          }}
          onOpenInspector={() => {
            if (window.innerWidth < 1280) {
              dispatchUi({ type: 'SET_DRAWER', drawer: 'inspector' });
            } else {
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: true } });
            }
          }}
          onAutoLayout={handleAutoLayout}
          onClearCanvas={handleClearCanvas}
          onLoadStarterTemplate={() =>
            handleLoadPreset(PIPELINE_PRESETS[0], activeWorkflowHarness)
          }
          onOpenLibraryDrawer={() =>
            dispatchUi({ type: 'SET_DRAWER', drawer: 'library' })
          }
          onOpenInspectorDrawer={() =>
            dispatchUi({ type: 'SET_DRAWER', drawer: 'inspector' })
          }
          isDark={theme === 'dark'}
          canUndo={historyCanUndo}
          canRedo={historyCanRedo}
          undoLabel={undoLabel}
          redoLabel={redoLabel}
          onUndo={handleUndo}
          onRedo={handleRedo}
          lintReport={lintReport}
          onFocusLintTarget={handleFocusLintTarget}
          highlightedStationId={ui.highlightedStationId}
          focusRequest={ui.focusRequest}
          zoomCommand={ui.zoomCommand}
          diagnosticsOpen={ui.activePopover === 'diagnostics'}
          onToggleDiagnostics={(next) => {
            if (typeof next === 'boolean') {
              dispatchUi({
                type: 'SET_POPOVER',
                popover: next ? 'diagnostics' : null,
              });
            } else {
              dispatchUi({ type: 'TOGGLE_POPOVER', popover: 'diagnostics' });
            }
          }}
          shortcutsOpen={ui.activePopover === 'shortcuts'}
          onToggleShortcuts={(next) => {
            if (typeof next === 'boolean') {
              dispatchUi({
                type: 'SET_POPOVER',
                popover: next ? 'shortcuts' : null,
              });
            } else {
              dispatchUi({ type: 'TOGGLE_POPOVER', popover: 'shortcuts' });
            }
          }}
          snapToGridEnabled={ui.snapToGridEnabled}
          onToggleSnapToGrid={toggleSnapToGrid}
          leftSidebarCollapsed={!leftSidebarOpen}
          rightSidebarCollapsed={!rightSidebarOpen}
          onExpandLeftSidebar={() =>
            dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { left: true } })
          }
          onExpandRightSidebar={() =>
            dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: true } })
          }
        />
      </main>

      {/* Desktop Inspector Panel (xl+) */}
      {rightSidebarOpen && (
        <div className="hidden xl:flex h-full shrink-0">
          <InspectorPanel
            {...sharedInspectorProps}
            onDuplicateStation={handleDuplicateStation}
            onDeleteStation={handleDeleteStation}
            onDeleteEdge={handleDeleteEdge}
            onCollapseSidebar={() =>
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: false } })
            }
          />
        </div>
      )}

      {/* Mobile & Tablet Slide-Over Drawers (< xl) */}
      {ui.activeDrawer && (
        <div
          className="xl:hidden fixed inset-0 z-40 bg-slate-900/40 dark:bg-slate-950/70 flex"
          onClick={closeDrawer}
        >
          {ui.activeDrawer === 'library' && (
            <div
              className="w-[88vw] max-w-sm h-full bg-white dark:bg-slate-900 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <LibrarySidebar
                {...sharedLibraryProps}
                onCloseDrawer={closeDrawer}
                onAddStationToCanvas={(def) => {
                  handleAddStationToCanvas(def);
                  closeDrawer();
                }}
              />
            </div>
          )}

          {ui.activeDrawer === 'inspector' && (
            <div
              className="ml-auto w-[92vw] max-w-md h-full bg-white dark:bg-slate-900 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <InspectorPanel
                {...sharedInspectorProps}
                onDuplicateStation={(id) => {
                  handleDuplicateStation(id);
                  closeDrawer();
                }}
                onDeleteStation={(id) => {
                  handleDeleteStation(id);
                  closeDrawer();
                }}
                onDeleteEdge={(id) => {
                  handleDeleteEdge(id);
                  closeDrawer();
                }}
                onCloseDrawer={closeDrawer}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
