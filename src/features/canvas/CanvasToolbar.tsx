import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  FolderPlus,
  Grid2x2,
  Info,
  Keyboard,
  LayoutGrid,
  Link2,
  Image as ImageIcon,
  Download,
  Copy,
  FileCode2,
  Map as MapIcon,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import type { PipelineLintReport } from '../../utils/pipelineLinter';
import type { DiagramExportOptions } from '../../utils/diagramExporter';

export type DiagramExportAction =
  | 'download-svg'
  | 'download-png'
  | 'copy-svg'
  | 'copy-mermaid'
  | 'download-mermaid';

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
  defaultViewMenuOpen?: boolean;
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
  onDiagramExport?: (action: DiagramExportAction, options: DiagramExportOptions) => Promise<void>;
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
  defaultViewMenuOpen = false,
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
  onDiagramExport,
}: CanvasToolbarProps) {
  const [viewMenuOpen, setViewMenuOpen] = useState(defaultViewMenuOpen);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const [diagramMenuOpen, setDiagramMenuOpen] = useState(false);
  const [diagramBusy, setDiagramBusy] = useState<DiagramExportAction | null>(null);
  const [copiedAction, setCopiedAction] = useState<DiagramExportAction | null>(null);
  const [diagramOptions, setDiagramOptions] = useState<DiagramExportOptions>({
    theme: 'auto',
    includeTitle: true,
    includeArtifactLinks: showArtifactDependencies,
    mermaidDirection: 'LR',
  });
  const diagramMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node | null)) {
        setViewMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewMenuOpen]);

  useEffect(() => {
    if (!diagramMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (diagramMenuRef.current && !diagramMenuRef.current.contains(event.target as Node | null)) {
        setDiagramMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDiagramMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [diagramMenuOpen]);

  const activeOverlaysCount =
    (showArtifactDependencies ? 1 : 0) +
    (allArtifactsExpanded && stationCount > 0 ? 1 : 0) +
    (minimapOpen ? 1 : 0);

  return (
    <div
      data-canvas-overlay="true"
      className="absolute bottom-3 inset-x-3 xl:inset-x-4 xl:bottom-4 z-20 flex items-center justify-between gap-2 pointer-events-none"
    >
      {/* Left group: Mobile Drawer Triggers + Undo/Redo & Diagnostics */}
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

      {/* Right group: Zoom / Fit / Auto-layout / View menu / Shortcuts */}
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

        {/* Grouped Canvas View Options Popover */}
        <div className="relative" ref={viewMenuRef}>
          <button
            type="button"
            data-testid="canvas-view-menu-toggle"
            aria-expanded={viewMenuOpen}
            aria-haspopup="menu"
            aria-label="Canvas view options"
            title="Canvas view options (Snap, Artifact links, I/O, Minimap)"
            onClick={() => {
              setDiagramMenuOpen(false);
              setViewMenuOpen((prev) => !prev);
            }}
            className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              viewMenuOpen || activeOverlaysCount > 0
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">View</span>
            {activeOverlaysCount > 0 && (
              <span className="font-mono tabular-nums text-[10.5px]">
                ({activeOverlaysCount})
              </span>
            )}
          </button>

          {viewMenuOpen && (
            <div
              role="menu"
              aria-label="Canvas view options"
              data-testid="canvas-view-menu"
              className="absolute right-0 bottom-full mb-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1.5 z-30 space-y-0.5"
            >
              {onToggleSnapToGrid && (
                <button
                  type="button"
                  role="menuitemcheckbox"
                  data-testid="snap-grid-toggle"
                  aria-checked={snapToGridEnabled}
                  aria-pressed={snapToGridEnabled}
                  onClick={onToggleSnapToGrid}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors text-left"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Grid2x2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="truncate">Snap to grid</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500">G</kbd>
                    <Check
                      className={`w-3.5 h-3.5 ${
                        snapToGridEnabled ? 'text-blue-600 dark:text-blue-400 opacity-100' : 'opacity-0'
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitemcheckbox"
                data-testid="artifact-links-toggle"
                aria-checked={showArtifactDependencies}
                aria-pressed={showArtifactDependencies}
                onClick={onToggleArtifactDependencies}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors text-left"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">Artifact links</span>
                </span>
                <Check
                  className={`w-3.5 h-3.5 shrink-0 ${
                    showArtifactDependencies ? 'text-blue-600 dark:text-blue-400 opacity-100' : 'opacity-0'
                  }`}
                  aria-hidden="true"
                />
              </button>

              {onToggleAllArtifacts && stationCount > 0 && (
                <button
                  type="button"
                  role="menuitemcheckbox"
                  data-testid="toggle-all-artifacts-btn"
                  aria-checked={allArtifactsExpanded}
                  aria-pressed={allArtifactsExpanded}
                  onClick={onToggleAllArtifacts}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors text-left"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {allArtifactsExpanded ? (
                      <ChevronsDownUp className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronsUpDown className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">Expand all I/O</span>
                  </span>
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      allArtifactsExpanded ? 'text-blue-600 dark:text-blue-400 opacity-100' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}

              {onToggleMinimap && (
                <button
                  type="button"
                  role="menuitemcheckbox"
                  data-testid="toggle-minimap-btn"
                  aria-checked={minimapOpen}
                  aria-pressed={minimapOpen}
                  onClick={onToggleMinimap}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors text-left"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <MapIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="truncate">Show minimap</span>
                  </span>
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      minimapOpen ? 'text-blue-600 dark:text-blue-400 opacity-100' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="relative" ref={diagramMenuRef}>
          <button
            type="button"
            data-testid="canvas-diagram-menu-toggle"
            aria-expanded={diagramMenuOpen}
            aria-haspopup="menu"
            aria-label="Diagram export options"
            title="Export pipeline diagram"
            onClick={() => {
              setViewMenuOpen(false);
              setDiagramMenuOpen((open) => !open);
            }}
            className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              diagramMenuOpen
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Diagram</span>
          </button>

          {diagramMenuOpen && (
            <div
              role="menu"
              aria-label="Diagram export"
              data-testid="canvas-diagram-menu"
              className="absolute right-0 bottom-full mb-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-2 z-30"
            >
              {stationCount === 0 ? (
                <div className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Add at least one station to the canvas to export a diagram
                </div>
              ) : (
                <>
                  <div className="px-1 pb-2">
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Appearance</label>
                    <div className="grid grid-cols-4 gap-1">
                      {(['auto', 'light', 'dark', 'transparent'] as const).map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          onClick={() => setDiagramOptions((current) => ({ ...current, theme }))}
                          className={`px-1 py-1 text-[10px] rounded border ${diagramOptions.theme === theme ? 'border-blue-600 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
                        >
                          {theme === 'auto' ? 'Match UI' : theme[0].toUpperCase() + theme.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between px-1 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                    <span>Include title header</span>
                    <input
                      type="checkbox"
                      checked={diagramOptions.includeTitle}
                      onChange={(event) => setDiagramOptions((current) => ({ ...current, includeTitle: event.target.checked }))}
                    />
                  </label>
                  {showArtifactDependencies && (
                    <label className="flex items-center justify-between px-1 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                      <span>Show artifact links</span>
                      <input
                        type="checkbox"
                        checked={diagramOptions.includeArtifactLinks}
                        onChange={(event) => setDiagramOptions((current) => ({ ...current, includeArtifactLinks: event.target.checked }))}
                      />
                    </label>
                  )}
                  <div className="flex items-center justify-between px-1 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                    <span>Mermaid direction</span>
                    <div className="flex gap-1">
                      {(['LR', 'TD'] as const).map((direction) => (
                        <button
                          key={direction}
                          type="button"
                          onClick={() => setDiagramOptions((current) => ({ ...current, mermaidDirection: direction }))}
                          className={`px-2 py-0.5 font-mono text-[10px] rounded border ${diagramOptions.mermaidDirection === direction ? 'border-blue-600 text-blue-700 dark:text-blue-300' : 'border-slate-200 dark:border-slate-700'}`}
                        >
                          {direction}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
                  {([
                    ['download-svg', 'Download SVG', '.svg', <Download className="w-3.5 h-3.5" />],
                    ['download-png', 'Download PNG (2×)', '2×', <ImageIcon className="w-3.5 h-3.5" />],
                    ['copy-svg', 'Copy SVG', '.svg', <Copy className="w-3.5 h-3.5" />],
                    ['copy-mermaid', 'Copy Mermaid', 'raw', <Copy className="w-3.5 h-3.5" />],
                    ['download-mermaid', 'Download Mermaid', '.mmd', <FileCode2 className="w-3.5 h-3.5" />],
                  ] as const).map(([action, label, hint, icon]) => (
                    <button
                      key={action}
                      type="button"
                      disabled={diagramBusy !== null}
                      onClick={async () => {
                        if (!onDiagramExport) return;
                        setDiagramBusy(action);
                        try {
                          await onDiagramExport(action, diagramOptions);
                          if (action === 'copy-svg' || action === 'copy-mermaid') {
                            setCopiedAction(action);
                            window.setTimeout(() => setCopiedAction(null), 1800);
                          }
                        } finally {
                          setDiagramBusy(null);
                        }
                      }}
                      className="w-full h-9 px-2 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                    >
                      {copiedAction === action ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : icon}
                      <span className="flex-1 text-left">{diagramBusy === action && action === 'download-png' ? 'Rendering PNG…' : label}</span>
                      <span className="font-mono text-[10px] text-slate-400">{hint}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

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
