import { useEffect } from 'react';
import type { WorkspaceView } from '../components/TopBar';
import type { ActiveModal, ActivePopover } from '../state/uiReducer';
import { CANVAS_GRID_SIZE } from '../utils/workflowGenerator';

interface UseEditorShortcutsParams {
  activeView: WorkspaceView;
  hasActiveEditorTab?: boolean;
  activeModal: ActiveModal;
  activePopover: ActivePopover;
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  snapToGridEnabled: boolean;
  onToggleCommandPalette: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateStation: (stationId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onNudgeStation: (stationId: string, dx: number, dy: number) => void;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onToggleSnapToGrid: () => void;
  onZoomCommand: (kind: 'in' | 'out' | 'fit') => void;
  onToggleShortcuts: () => void;
  onClosePopover: () => void;
  onClearSelection: () => void;
  onShowNotice: (message: string) => void;
}

export function useEditorShortcuts({
  activeView,
  hasActiveEditorTab = false,
  activeModal,
  activePopover,
  selectedStationId,
  selectedEdgeId,
  snapToGridEnabled,
  onToggleCommandPalette,
  onUndo,
  onRedo,
  onDuplicateStation,
  onDeleteEdge,
  onDeleteStation,
  onNudgeStation,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onToggleSnapToGrid,
  onZoomCommand,
  onToggleShortcuts,
  onClosePopover,
  onClearSelection,
  onShowNotice,
}: UseEditorShortcutsParams) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isBlockingModal =
        activeModal !== null && activeModal.type !== 'command-palette';
      if (isBlockingModal) return;

      const isMod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Quick Command Palette (Cmd+K / Ctrl+K) works globally
      if (isMod && key === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      if (activeModal?.type === 'command-palette') return;
      if (hasActiveEditorTab) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Undo / Redo across workspace
      if (isMod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        onUndo();
        return;
      }
      if ((isMod && key === 'z' && e.shiftKey) || (isMod && key === 'y')) {
        e.preventDefault();
        onRedo();
        return;
      }

      if (activeView !== 'editor') return;

      // Duplicate selected station
      if (isMod && key === 'd' && selectedStationId) {
        e.preventDefault();
        onDuplicateStation(selectedStationId);
        return;
      }

      // Delete selected station or edge
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isMod) {
        if (selectedEdgeId) {
          e.preventDefault();
          onDeleteEdge(selectedEdgeId);
          onShowNotice('Removed connection (Ctrl+Z to undo)');
          return;
        }
        if (selectedStationId) {
          e.preventDefault();
          onDeleteStation(selectedStationId);
          return;
        }
      }

      // Arrow key station nudging
      if (
        selectedStationId &&
        !isMod &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = snapToGridEnabled ? CANVAS_GRID_SIZE : e.shiftKey ? 24 : 8;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        onNudgeStation(selectedStationId, dx, dy);
        return;
      }

      // Viewport zoom / fit / snap / desktop sidebar toggles
      if (!isMod && !e.altKey) {
        if (e.key === '[') {
          e.preventDefault();
          onToggleLeftSidebar();
          return;
        }
        if (e.key === ']') {
          e.preventDefault();
          onToggleRightSidebar();
          return;
        }
        if (key === 'g') {
          e.preventDefault();
          onToggleSnapToGrid();
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          onZoomCommand('in');
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          onZoomCommand('out');
          return;
        }
        if (e.key === '0' || key === 'f') {
          e.preventDefault();
          onZoomCommand('fit');
          return;
        }
        if (e.key === '?') {
          e.preventDefault();
          onToggleShortcuts();
          return;
        }
        if (e.key === 'Escape') {
          if (activePopover !== null) {
            onClosePopover();
          } else {
            onClearSelection();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    hasActiveEditorTab,
    activeModal,
    activePopover,
    selectedEdgeId,
    selectedStationId,
    snapToGridEnabled,
    onToggleCommandPalette,
    onUndo,
    onRedo,
    onDuplicateStation,
    onDeleteEdge,
    onDeleteStation,
    onNudgeStation,
    onToggleLeftSidebar,
    onToggleRightSidebar,
    onToggleSnapToGrid,
    onZoomCommand,
    onToggleShortcuts,
    onClosePopover,
    onClearSelection,
    onShowNotice,
  ]);
}
