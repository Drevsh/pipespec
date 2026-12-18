import { useCallback, useEffect, useState } from 'react';
import { PIPELINE_PRESETS } from '../data/starterLibrary';
import { useAuth } from '../state/AuthContext';
import { useWorkspace } from '../state/WorkspaceContext';
import { getWorkflowPolicyIds } from '../utils/workflowPolicies';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
} from '../types/pipeline';
import { GlobalScopeBar, type WorkflowSettingsFocusSection } from './GlobalScopeBar';
import { InspectorPanel } from './InspectorPanel';
import { LibrarySidebar } from './LibrarySidebar';
import { PipelineCanvas } from './PipelineCanvas';
import { ResizablePanel } from './ResizablePanel';

const LIBRARY_WIDTH_STORAGE_KEY = 'pipespec_library_width_v1';
const INSPECTOR_WIDTH_STORAGE_KEY = 'pipespec_inspector_width_v1';

function loadPanelWidths(
  key: string,
  defaults: { desktop: number; drawer: number },
): { desktop: number; drawer: number } {
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && 'desktop' in parsed && 'drawer' in parsed &&
        typeof parsed.desktop === 'number' && Number.isFinite(parsed.desktop) &&
        typeof parsed.drawer === 'number' && Number.isFinite(parsed.drawer)) {
      return { desktop: parsed.desktop, drawer: parsed.drawer };
    }
    console.warn(`Invalid saved panel widths for ${key}; using defaults.`);
  } catch (error) {
    console.warn(`Could not load panel widths for ${key}:`, error);
  }
  return defaults;
}

export function EditorWorkspace() {
  const [multiSelection, setMultiSelection] = useState<string[]>([]);
  const [workflowTabFocus, setWorkflowTabFocus] = useState<{
    section: WorkflowSettingsFocusSection;
    nonce: number;
  }>({ section: 'metadata', nonce: 0 });
  const handleMultiSelectionChange = useCallback((ids: string[]) => setMultiSelection(ids), []);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1024 : window.innerWidth,
  );
  const [libraryWidths, setLibraryWidths] = useState(() => loadPanelWidths(LIBRARY_WIDTH_STORAGE_KEY, {
    desktop: 272,
    drawer: typeof window === 'undefined' ? 384 : Math.min(window.innerWidth * 0.88, 384),
  }));
  const [inspectorWidths, setInspectorWidths] = useState(() => loadPanelWidths(INSPECTOR_WIDTH_STORAGE_KEY, {
    desktop: 352,
    drawer: typeof window === 'undefined' ? 448 : Math.min(window.innerWidth * 0.92, 448),
  }));
  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', updateViewportWidth);
    return () => window.removeEventListener('resize', updateViewportWidth);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_WIDTH_STORAGE_KEY, JSON.stringify(libraryWidths));
    } catch (error) {
      console.warn('Could not save library widths:', error);
    }
  }, [libraryWidths]);
  useEffect(() => {
    try {
      localStorage.setItem(INSPECTOR_WIDTH_STORAGE_KEY, JSON.stringify(inspectorWidths));
    } catch (error) {
      console.warn('Could not save inspector widths:', error);
    }
  }, [inspectorWidths]);

  const { requestSignIn } = useAuth();
  const {
    theme,
    userPreferences,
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
    hasUnpublishedChanges,
    draggingDefinition,
    setDraggingDefinition,
    touchDrag,
    handleStartTouchDrag,
    openModal,
    toggleSnapToGrid,
    handleUndo,
    handleRedo,
    skillUploadError,
    clearSkillUploadError,
    handleUploadFiles,
    handleAddStationToCanvas,
    handleDropNewStation,
    handleAddStationAndConnect,
    handlePasteSubgraph,
    handleBeginStationDrag,
    handleMoveStation,
    handleEndStationDrag,
    handleUpdateStation,
    handleDuplicateStation,
    handleBulkStations,
    handleDeleteStation,
    handleCreateCanvasPhaseFrame,
    handleAddStationsToCanvasPhaseFrame,
    handleRenameCanvasPhaseFrame,
    handleRemoveStationsFromCanvasPhaseFrame,
    handleDeleteCanvasPhaseFrame,
    handleAddCanvasStickyNote,
    handleUpdateCanvasStickyNote,
    handleDeleteCanvasStickyNote,
    handleAssignToStation,
    handleRemoveFromStation,
    handleToggleSelectedStationDefinition,
    handleAssignGlobal,
    handleRemoveGlobal,
    handleToggleGlobalAssignment,
    handleToggleWorkflowMcp,
    handleToggleWorkflowBinaryFile,
    handleDropBinaryFiles,
    handleAssignBinaryFileToStation,
    handleRemoveBinaryFileFromStation,
    handleToggleSelectedStationBinaryFile,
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
    handleLoadPreset,
    handleFocusLintTarget,
    showNotice,
    canContribute,
    workflowCollections,
    canEditDefinition,
    canEditMcpServer,
    canEditBinaryFile,
    canEditWorkflow,
    canEditCollection,
    isWorkflowPublished,
    handlePublishWorkflow,
    handleDiscardAndReloadWorkflow,
    handleAssignWorkflowsToCollection,
  } = useWorkspace();

  const leftSidebarOpen = ui.panelLayout.left;
  const rightSidebarOpen = ui.panelLayout.right;
  const desktopLibraryWidth = Math.min(
    640,
    Math.max(240, libraryWidths.desktop),
    Math.max(240, viewportWidth - 320 - (rightSidebarOpen ? 240 : 0)),
  );
  const desktopInspectorWidth = Math.min(
    640,
    Math.max(240, inspectorWidths.desktop),
    Math.max(240, viewportWidth - 320 - (leftSidebarOpen ? desktopLibraryWidth : 0)),
  );

  const closeDrawer = () => dispatchUi({ type: 'SET_DRAWER', drawer: null });

  const handleGuardedCreateNew = (inferredKind: DefinitionKind) => {
    if (!canContribute) {
      showNotice('Sign in as admin to add new stations, agents, skills, or policies.');
      return;
    }
    openModal({ type: 'definition', definition: null, defaultKind: inferredKind });
  };

  const handleGuardedCreateMcpServer = () => {
    if (!canContribute) {
      showNotice('Sign in as admin to add a new MCP server configuration.');
      return;
    }
    openModal({ type: 'mcp', server: null });
  };

  const handleOpenUploadBinaryFile = (
    initialFile?: File,
    options?: { assignToWorkflow?: boolean; assignToSelectedStation?: boolean },
  ) => {
    openModal({
      type: 'binary-file',
      file: null,
      initialSelectedFile: initialFile ?? null,
      defaultAssignToWorkflow: options?.assignToWorkflow ?? false,
      defaultAssignToSelectedStation: options?.assignToSelectedStation ?? Boolean(selectedStation),
    });
  };

  const sharedLibraryProps = {
    definitions: state.definitions,
    mcpServers: state.mcpServers || [],
    binaryFiles: state.binaryFiles || [],
    workflowMcpServerIds: state.workflow.mcpServerIds || [],
    targetHarness: activeWorkflowHarness,
    globalAgentIds: state.workflow.globalAgentIds,
    globalSkillIds: state.workflow.globalSkillIds,
    globalBinaryFileIds: state.workflow.globalBinaryFileIds || [],
    workflowPolicyIds: getWorkflowPolicyIds(state.workflow, state.definitions),
    selectedStation: multiSelection.length > 1 && ui.selectedStationId && multiSelection.includes(ui.selectedStationId) ? undefined : selectedStation,
    stationUsageCounts,
    canContribute,
    canEditDefinition,
    canEditMcpServer,
    canEditBinaryFile,
    onToggleStationAssignment: handleToggleSelectedStationDefinition,
    onToggleStationBinaryFile: handleToggleSelectedStationBinaryFile,
    onClearSelectedStation: () => dispatchUi({ type: 'SELECT_STATION', stationId: null }),
    skillUploadError,
    onDismissSkillUploadError: clearSkillUploadError,
    onUploadFiles: handleUploadFiles,
    onCreateNew: handleGuardedCreateNew,
    onEditDefinition: (
      definition: MarkdownDefinition,
      initialMarkdownView?: 'source' | 'preview',
    ) =>
      openModal({
        type: 'definition',
        definition,
        defaultKind: definition.kind,
        initialMarkdownView,
      }),
    onToggleGlobalAssignment: handleToggleGlobalAssignment,
    onCreateMcpServer: handleGuardedCreateMcpServer,
    onEditMcpServer: (server: McpServerConfig) =>
      openModal({ type: 'mcp', server }),
    onToggleWorkflowMcpServer: handleToggleWorkflowMcp,
    onUploadBinaryFile: (initialFile?: File) =>
      handleOpenUploadBinaryFile(initialFile),
    onDropBinaryFiles: (files: File[]) => void handleDropBinaryFiles(files, null),
    onEditBinaryFile: (file: BinaryFileAsset) =>
      openModal({ type: 'binary-file', file }),
    onToggleWorkflowBinaryFile: handleToggleWorkflowBinaryFile,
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
    binaryFiles: state.binaryFiles || [],
    selectedStationId: ui.selectedStationId,
    selectedEdgeId: ui.selectedEdgeId,
    selectedStationIds: multiSelection,
    onBulkStations: handleBulkStations,
    generatedMarkdown,
    resolveVariables: ui.resolveVariables,
    onToggleResolveVariables: (resolve: boolean) =>
      dispatchUi({ type: 'SET_RESOLVE_VARIABLES', resolve }),
    artifactContracts: lintReport.artifactContracts,
    onUpdateWorkflow: handleUpdateWorkflow,
    onChangeWorkflowHarness: handleChangeWorkflowHarness,
    onUpdateStation: handleUpdateStation,
    onRemoveFromStation: handleRemoveFromStation,
    onRemoveBinaryFileFromStation: handleRemoveBinaryFileFromStation,
    onRemoveGlobal: handleRemoveGlobal,
    onToggleWorkflowBinaryFile: handleToggleWorkflowBinaryFile,
    onUploadBinaryFile: () =>
      handleOpenUploadBinaryFile(undefined, { assignToWorkflow: true }),
    onEditBinaryFile: (file: BinaryFileAsset) =>
      openModal({ type: 'binary-file', file }),
    onUpdateEdge: handleUpdateEdge,
    onEditDefinition: (
      definition: MarkdownDefinition,
      options?: { initialMarkdownView?: 'source' | 'preview'; previewOnly?: boolean },
    ) =>
      openModal({
        type: 'definition',
        definition,
        defaultKind: definition.kind,
        initialMarkdownView: options?.initialMarkdownView,
        previewOnly: options?.previewOnly,
      }),
    onToggleWorkflowMcp: handleToggleWorkflowMcp,
    onCreateMcpServer: handleGuardedCreateMcpServer,
    onEditMcpServer: (server: McpServerConfig) =>
      openModal({ type: 'mcp', server }),
    openWorkflowTabNonce: workflowTabFocus.nonce,
    workflowFocusSection: workflowTabFocus.section,
  };

  const activeWorkflowPublished = isWorkflowPublished(workspace.activeWorkflowId);
  const canEditActiveWorkflow = canEditWorkflow(workspace.activeWorkflowId);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden relative">
      {/* Desktop Library Sidebar (xl+) */}
      {leftSidebarOpen && (
        <ResizablePanel
          side="library"
          width={libraryWidths.desktop}
          maxWidth={Math.min(640, Math.max(240, viewportWidth - (rightSidebarOpen ? desktopInspectorWidth : 0) - 320))}
          onWidthChange={(desktop) => setLibraryWidths((prev) => ({ ...prev, desktop }))}
        >
          <LibrarySidebar
            {...sharedLibraryProps}
            onCollapseSidebar={() =>
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { left: false } })
            }
            onAddStationToCanvas={(def) => handleAddStationToCanvas(def)}
          />
        </ResizablePanel>
      )}

      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <GlobalScopeBar
          workflowTitle={state.workflow.title}
          targetHarness={activeWorkflowHarness}
          definitions={state.definitions}
          mcpServers={state.mcpServers || []}
          binaryFiles={state.binaryFiles || []}
          globalAgentIds={state.workflow.globalAgentIds}
          globalSkillIds={state.workflow.globalSkillIds}
          globalBinaryFileIds={state.workflow.globalBinaryFileIds || []}
          workflowMcpServerIds={state.workflow.mcpServerIds || []}
          workflowPolicyIds={getWorkflowPolicyIds(state.workflow, state.definitions)}
          workflows={workspace.workflows}
          activeWorkflowId={workspace.activeWorkflowId}
          canContribute={canContribute}
          isActiveWorkflowPublished={activeWorkflowPublished}
          hasUnpublishedChanges={hasUnpublishedChanges}
          hasLocalChanges={hasUnpublishedChanges || historyCanUndo}
          canEditActiveWorkflow={canEditActiveWorkflow}
          onPublishActiveWorkflow={() => handlePublishWorkflow(workspace.activeWorkflowId)}
          onDiscardAndReloadWorkflow={handleDiscardAndReloadWorkflow}
          onRequestSignIn={requestSignIn}
          workflowCollections={workflowCollections}
          canEditCollection={canEditCollection}
          onAssignWorkflowToCollection={handleAssignWorkflowsToCollection}
          onOpenNewCollectionForActive={() =>
            dispatchUi({
              type: 'SET_WORKSPACE_PAGE',
              page: { kind: 'create', initialWorkflowIds: [workspace.activeWorkflowId] },
            })
          }
          draggingDefinition={draggingDefinition}
          isTouchDropTarget={Boolean(touchDrag?.hoverGlobal)}
          onDragEndDefinition={() => setDraggingDefinition(null)}
          onAssignGlobal={handleAssignGlobal}
          onToggleWorkflowBinaryFile={handleToggleWorkflowBinaryFile}
          onDropBinaryFiles={(files) => void handleDropBinaryFiles(files, { kind: 'workflow' })}
          onOpenCommandPalette={() => openModal({ type: 'command-palette' })}
          onSelectWorkflowSettings={(section = 'metadata') => {
            setWorkflowTabFocus((prev) => ({ section, nonce: prev.nonce + 1 }));
            if (typeof window !== 'undefined' && window.innerWidth < 1280) {
              dispatchUi({ type: 'SET_DRAWER', drawer: 'inspector' });
            } else {
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: true } });
            }
          }}
          onOpenNewWorkflow={() =>
            openModal({
              type: 'new-workflow',
              initialHarness: userPreferences.defaultTargetHarness,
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
          workflowId={workspace.activeWorkflowId}
          pipelineState={state}
          stations={state.stations}
          edges={state.edges}
          canvasAnnotations={state.canvasAnnotations}
          definitions={state.definitions}
          binaryFiles={state.binaryFiles || []}
          selectedStationId={ui.selectedStationId}
          selectedEdgeId={ui.selectedEdgeId}
          onMultiSelectionChange={handleMultiSelectionChange}
          draggingDefinition={draggingDefinition}
          touchDropTargetStationId={touchDrag?.hoverStationId || null}
          onDragEndDefinition={() => setDraggingDefinition(null)}
          onSelectStation={(stationId) =>
            dispatchUi({ type: 'SELECT_STATION', stationId })
          }
          onSelectEdge={(edgeId) => dispatchUi({ type: 'SELECT_EDGE', edgeId })}
          onBeginStationDrag={handleBeginStationDrag}
          onMoveStation={handleMoveStation}
          onResizeStation={(stationId, width) => handleUpdateStation(stationId, { width })}
          onRenameStation={(stationId, label) => handleUpdateStation(stationId, { label })}
          onEndStationDrag={handleEndStationDrag}
          onDropNewStation={handleDropNewStation}
          onAddStationAndConnect={handleAddStationAndConnect}
          onPasteSubgraph={handlePasteSubgraph}
          onCreateNewStationTemplate={() => handleGuardedCreateNew('station')}
          onShowNotice={showNotice}
          onAssignToStation={handleAssignToStation}
          onRemoveFromStation={handleRemoveFromStation}
          onAssignBinaryFileToStation={handleAssignBinaryFileToStation}
          onAssignBinaryFileToWorkflow={(fileId) => {
            if (
              (state.binaryFiles || []).some((file) => file.id === fileId) &&
              !(state.workflow.globalBinaryFileIds || []).includes(fileId)
            ) {
              handleToggleWorkflowBinaryFile(fileId);
            }
          }}
          onDropBinaryFiles={(files, stationId) => void handleDropBinaryFiles(
            files,
            stationId ? { kind: 'station', stationId } : { kind: 'workflow' },
          )}
          onRemoveBinaryFileFromStation={handleRemoveBinaryFileFromStation}
          onConnectStations={handleConnectStations}
          onDeleteStation={handleDeleteStation}
          onCreateCanvasPhaseFrame={handleCreateCanvasPhaseFrame}
          onAddStationsToCanvasPhaseFrame={handleAddStationsToCanvasPhaseFrame}
          onRenameCanvasPhaseFrame={handleRenameCanvasPhaseFrame}
          onRemoveStationsFromCanvasPhaseFrame={handleRemoveStationsFromCanvasPhaseFrame}
          onDeleteCanvasPhaseFrame={handleDeleteCanvasPhaseFrame}
          onAddCanvasStickyNote={handleAddCanvasStickyNote}
          onUpdateCanvasStickyNote={handleUpdateCanvasStickyNote}
          onDeleteCanvasStickyNote={handleDeleteCanvasStickyNote}
          onDuplicateStation={handleDuplicateStation}
          onEditStationDefinition={(definition) =>
            openModal({ type: 'definition', definition, defaultKind: 'station' })
          }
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
          defaultShowMinimap={userPreferences.canvasDefaults.showMinimap}
          defaultShowArtifactLinks={userPreferences.canvasDefaults.showArtifactLinks}
          defaultExpandStationIo={userPreferences.canvasDefaults.expandStationIo}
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
        <ResizablePanel
          side="inspector"
          width={inspectorWidths.desktop}
          maxWidth={Math.min(640, Math.max(240, viewportWidth - (leftSidebarOpen ? desktopLibraryWidth : 0) - 320))}
          onWidthChange={(desktop) => setInspectorWidths((prev) => ({ ...prev, desktop }))}
        >
          <InspectorPanel
            {...sharedInspectorProps}
            onDuplicateStation={handleDuplicateStation}
            onDeleteStation={handleDeleteStation}
            onDeleteEdge={handleDeleteEdge}
            onCollapseSidebar={() =>
              dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { right: false } })
            }
          />
        </ResizablePanel>
      )}

      {/* Mobile & Tablet Slide-Over Drawers (< xl) */}
      {ui.activeDrawer && (
        <div
          className="xl:hidden fixed inset-0 z-40 bg-slate-900/40 dark:bg-slate-950/70 flex"
          onClick={closeDrawer}
        >
          {ui.activeDrawer === 'library' && (
            <ResizablePanel
              side="library"
              drawer
              width={libraryWidths.drawer}
              maxWidth={Math.max(0, Math.min(640, viewportWidth - 32))}
              onWidthChange={(drawer) => setLibraryWidths((prev) => ({ ...prev, drawer }))}
            >
              <LibrarySidebar
                {...sharedLibraryProps}
                onCloseDrawer={closeDrawer}
                onAddStationToCanvas={(def) => {
                  handleAddStationToCanvas(def);
                  closeDrawer();
                }}
              />
            </ResizablePanel>
          )}

          {ui.activeDrawer === 'inspector' && (
            <ResizablePanel
              side="inspector"
              drawer
              width={inspectorWidths.drawer}
              maxWidth={Math.max(0, Math.min(640, viewportWidth - 32))}
              onWidthChange={(drawer) => setInspectorWidths((prev) => ({ ...prev, drawer }))}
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
            </ResizablePanel>
          )}
        </div>
      )}
    </div>
  );
}
