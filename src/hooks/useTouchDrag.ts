import { useCallback, useEffect, useRef, useState } from 'react';
import type { DefinitionKind, MarkdownDefinition } from '../types/pipeline';

export interface TouchDragState {
  def: MarkdownDefinition;
  x: number;
  y: number;
  hoverStationId: string | null;
  hoverGlobal: boolean;
}

interface UseTouchDragParams {
  onCloseDrawer: () => void;
  onAssignToStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onSelectStation: (stationId: string) => void;
  onAssignGlobal: (defId: string, kind: DefinitionKind) => void;
  onAddStationToCanvas: (def: MarkdownDefinition) => void;
}

export function useTouchDrag({
  onCloseDrawer,
  onAssignToStation,
  onSelectStation,
  onAssignGlobal,
  onAddStationToCanvas,
}: UseTouchDragParams) {
  const [draggingDefinition, setDraggingDefinition] = useState<MarkdownDefinition | null>(
    null,
  );
  const [touchDrag, setTouchDrag] = useState<TouchDragState | null>(null);

  const handlersRef = useRef({
    onAssignToStation,
    onSelectStation,
    onAssignGlobal,
    onAddStationToCanvas,
  });
  handlersRef.current = {
    onAssignToStation,
    onSelectStation,
    onAssignGlobal,
    onAddStationToCanvas,
  };

  const handleStartTouchDrag = useCallback(
    (def: MarkdownDefinition, clientX: number, clientY: number) => {
      onCloseDrawer();
      setDraggingDefinition(def);
      setTouchDrag({
        def,
        x: clientX,
        y: clientY,
        hoverStationId: null,
        hoverGlobal: false,
      });
    },
    [onCloseDrawer],
  );

  useEffect(() => {
    if (!touchDrag) return;

    const handleMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const stationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const globalEl = el?.closest(
        '[data-testid="global-workflow-scope"]',
      ) as HTMLElement | null;
      setTouchDrag((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              hoverStationId: stationEl?.dataset.stationId || null,
              hoverGlobal: Boolean(globalEl),
            }
          : null,
      );
    };

    const handleUp = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const stationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const globalEl = el?.closest(
        '[data-testid="global-workflow-scope"]',
      ) as HTMLElement | null;
      const canvasEl = el?.closest('[data-testid="pipeline-canvas"]') as HTMLElement | null;
      const def = touchDrag.def;

      if (stationEl?.dataset.stationId && (def.kind === 'agent' || def.kind === 'skill')) {
        handlersRef.current.onAssignToStation(stationEl.dataset.stationId, def.id, def.kind);
        handlersRef.current.onSelectStation(stationEl.dataset.stationId);
      } else if (
        globalEl &&
        (def.kind === 'agent' || def.kind === 'skill' || def.kind === 'workflow')
      ) {
        handlersRef.current.onAssignGlobal(def.id, def.kind);
      } else if (canvasEl && def.kind === 'station') {
        handlersRef.current.onAddStationToCanvas(def);
      }

      setTouchDrag(null);
      setDraggingDefinition(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [touchDrag]);

  return {
    draggingDefinition,
    setDraggingDefinition,
    touchDrag,
    handleStartTouchDrag,
  };
}
