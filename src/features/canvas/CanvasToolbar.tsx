import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronsDownUp,
  ChevronsUpDown,
  FolderPlus,
  Grid2x2,
  Info,
  Keyboard,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { PipelineLintReport } from '../../utils/pipelineLinter';

interface CanvasToolbarProps {
  zoom: number;
  stationCount: number;
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  lintReport: PipelineLintReport;
  diagnosticsOpen: boolean;
  shortcutsOpen: boolean;
  snapToGridEnabled: boolean;
  showArtifactDependencies: boolean;
  allArtifactsExpanded?: boolean;
  minimapOpen?: boolean;
  onOpenLibraryDrawer?: () => void;
  onOpenInspectorDrawer?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onToggleDiagnostics: (open?: boolean) => void;
  onToggleShortcuts: (open?: boolean) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom?: () => void;
  onFitView: () => void;
  onToggleSnapToGrid?: () => void;
  onToggleArtifactDependencies: () => void;
  onToggleAllArtifacts?: () => void;
  onToggleMinimap?: () => void;
  onAutoLayout: () => void;
  onClearCanvas: () => void;
}

export function CanvasToolbar({
  zoom,
  stationCount,
  selectedStationId,
  selectedEdgeId,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  lintReport,
  diagnosticsOpen,
  shortcutsOpen,
  snapToGridEnabled,
  showArtifactDependencies,
  allArtifactsExpanded = false,
  minimapOpen = false,
  onOpenLibraryDrawer,
  onOpenInspectorDrawer,
  onUndo,
  onRedo,
  onToggleDiagnostics,
  onToggleShortcuts,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onFitView,
  onToggleSnapToGrid,
  onToggleArtifactDependencies,
  onToggleAllArtifacts,
  onToggleMinimap,
  onAutoLayout,
  onClearCanvas,
}: CanvasToolbarProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (stationCount === 0 && confirmingClear) {
      setConfirmingClear(false);
    }
  }, [stationCount, confirmingClear]);

  useEffect(() => {
    if (!confirmingClear) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmingClear(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmingClear]);

  return (
    <div data-canvas-overlay="true" className="absolute bottom-3 inset-x-3 xl:inset-x-4 xl:bottom-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
      {/* Left group: Mobile Drawer Triggers + Desktop Undo/Redo & Diagnostics */}
      <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
        {(onOpenLibraryDrawer || onOpenInspectorDrawer) && (
          <div className="xl:hidden flex items-center gap-1.5">
            {onOpenLibraryDrawer && (
              <button
                type="button"
                data-tour="library-trigger"
                onClick={onOpenLibraryDrawer}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md shadow-sm transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                Library
              </button>
            )}
            {onOpenInspectorDrawer && (
              <button
                type="button"
                data-tour="inspector-trigger"
                onClick={onOpenInspectorDrawer}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md shadow-sm transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                <span className="hidden xs:inline">
                  {selectedStationId
                    ? 'Inspect'
                    : selectedEdgeId
                      ? 'Edge'
                      : 'Settings'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Undo / Redo + Diagnostics cluster */}
        <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xs">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}
            title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo (Ctrl+Z)'}
            className="min-w-[30px] min-h-[30px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={redoLabel ? `Redo: ${redoLabel}` : 'Redo'}
            title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo (Ctrl+Shift+Z)'}
            className="min-w-[30px] min-h-[30px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            data-testid="diagnostics-toggle"
            aria-expanded={diagnosticsOpen}
            aria-label={`Pipeline diagnostics: ${lintReport.errorCount} errors, ${lintReport.warningCount} warnings, ${lintReport.infoCount} info`}
            title="Toggle pipeline diagnostics"
            onClick={() => onToggleDiagnostics()}
            className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              diagnosticsOpen
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {lintReport.errorCount === 0 &&
            lintReport.warningCount === 0 &&
            lintReport.infoCount === 0 ? (
              <>
                <CheckCircle2
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-400">
                  0 issues
                </span>
              </>
            ) : (
              <>
                {lintReport.errorCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-red-600 dark:text-red-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {lintReport.errorCount}
                  </span>
                )}
                {lintReport.warningCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {lintReport.warningCount}
                  </span>
                )}
                {lintReport.infoCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                    <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {lintReport.infoCount}
                  </span>
                )}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Right group: Zoom / Fit / Layout / Clear / Shortcuts */}
      <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xs pointer-events-auto">
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom out"
          title="Zoom out (-)"
          className="hidden sm:inline-flex p-1.5 items-center justify-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
        >
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="zoom-reset-btn"
          onClick={onResetZoom}
          disabled={!onResetZoom}
          title="Reset zoom to 100%"
          aria-label={`Current zoom ${Math.round(zoom * 100)}% — click to reset to 100%`}
          className="hidden sm:inline-block px-1.5 py-1 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded min-w-[44px] text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom in"
          title="Zoom in (=)"
          className="hidden sm:inline-flex p-1.5 items-center justify-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
        <button
          type="button"
          onClick={onFitView}
          aria-label="Fit pipeline to view"
          title="Fit to view (0)"
          className="min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Fit</span>
        </button>
        {onToggleSnapToGrid && (
          <button
            type="button"
            data-testid="snap-grid-toggle"
            aria-pressed={snapToGridEnabled}
            onClick={onToggleSnapToGrid}
            aria-label={snapToGridEnabled ? 'Disable snap to grid' : 'Enable snap to grid'}
            title={
              snapToGridEnabled
                ? 'Snap to 24px grid enabled (G)'
                : 'Snap to 24px grid disabled (G)'
            }
            className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              snapToGridEnabled
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Snap</span>
          </button>
        )}
        <button
          type="button"
          data-testid="artifact-links-toggle"
          aria-label="Show artifact dependency links"
          aria-pressed={showArtifactDependencies}
          title={showArtifactDependencies ? 'Hide artifact dependency links' : 'Show artifact dependency links'}
          onClick={onToggleArtifactDependencies}
          className={`min-w-[30px] min-h-[30px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            showArtifactDependencies
              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        {onToggleAllArtifacts && stationCount > 0 && (
          <button
            type="button"
            data-testid="toggle-all-artifacts-btn"
            aria-pressed={allArtifactsExpanded}
            aria-label={allArtifactsExpanded ? 'Collapse all station I/O' : 'Expand all station I/O'}
            title={allArtifactsExpanded ? 'Collapse all station I/O drawers' : 'Expand all station I/O drawers'}
            onClick={onToggleAllArtifacts}
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              allArtifactsExpanded
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {allArtifactsExpanded ? (
              <ChevronsDownUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronsUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">I/O</span>
          </button>
        )}
        {onToggleMinimap && (
          <button
            type="button"
            data-testid="toggle-minimap-btn"
            aria-pressed={minimapOpen}
            aria-label={minimapOpen ? 'Hide minimap' : 'Show minimap'}
            title={minimapOpen ? 'Hide canvas minimap' : 'Show canvas minimap'}
            onClick={onToggleMinimap}
            className={`hidden sm:inline-flex items-center justify-center p-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              minimapOpen
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onAutoLayout}
          aria-label="Auto-layout stations"
          title="Auto-layout stations left to right"
          className="min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Auto-layout</span>
        </button>
        <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
        {confirmingClear ? (
          <div
            data-testid="canvas-clear-confirm"
            className="hidden sm:inline-flex items-center gap-1 px-1"
          >
            <span className="text-[11px] font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
              Clear?
            </span>
            <button
              type="button"
              data-testid="canvas-clear-confirm-yes"
              onClick={() => {
                setConfirmingClear(false);
                onClearCanvas();
              }}
              className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded transition-colors whitespace-nowrap"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
            >
              No
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="canvas-clear-button"
            disabled={stationCount === 0}
            onClick={() => setConfirmingClear(true)}
            aria-label="Clear canvas"
            title="Remove all stations and edges from canvas"
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-600 rounded transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
        <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
        <button
          type="button"
          data-testid="shortcuts-toggle"
          aria-expanded={shortcutsOpen}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          onClick={() => onToggleShortcuts()}
          className={`hidden sm:inline-flex items-center justify-center p-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            shortcutsOpen
              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
