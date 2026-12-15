import { useEffect, useRef, useState } from 'react';
import type { CanvasStation } from '../../types/pipeline';
import { boundsIntersect, selectionBounds } from './canvasGeometry';

export interface SelectionDragState {
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface UseCanvasMarqueeArgs {
  workflowId: string;
  stations: CanvasStation[];
  selectedStationId: string | null;
  onMultiSelectionChange?: (stationIds: string[]) => void;
  onSelectStation: (stationId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
}

export function useCanvasMarquee({
  workflowId,
  stations,
  selectedStationId,
  onMultiSelectionChange,
  onSelectStation,
  onSelectEdge,
}: UseCanvasMarqueeArgs) {
  const selectionWorkflowRef = useRef(workflowId);
  const [selectedStationIds, setSelectedStationIds] = useState<Set<string>>(
    () => new Set(selectedStationId ? [selectedStationId] : []),
  );
  const [selectionDrag, setSelectionDrag] = useState<SelectionDragState | null>(null);

  useEffect(() => {
    onMultiSelectionChange?.([...selectedStationIds]);
  }, [selectedStationIds, onMultiSelectionChange]);

  useEffect(() => {
    if (selectionWorkflowRef.current === workflowId) return;
    selectionWorkflowRef.current = workflowId;
    setSelectedStationIds(new Set(selectedStationId ? [selectedStationId] : []));
  }, [workflowId, selectedStationId]);

  useEffect(() => {
    setSelectedStationIds((previous) => {
      if (!selectedStationId) return previous.size ? new Set() : previous;
      if (previous.has(selectedStationId)) return previous;
      return new Set([selectedStationId]);
    });
  }, [selectedStationId]);

  useEffect(() => {
    const stationIds = new Set(stations.map((station) => station.id));
    setSelectedStationIds((previous) => {
      const remaining = [...previous].filter((id) => stationIds.has(id));
      return remaining.length === previous.size ? previous : new Set(remaining);
    });
  }, [stations]);

  const commitMarqueeSelection = (
    container: HTMLElement,
    drag: SelectionDragState,
    clientX: number,
    clientY: number,
  ) => {
    const bounds = selectionBounds(drag.startX, drag.startY, clientX, clientY);
    if (bounds.right - bounds.left >= 4 || bounds.bottom - bounds.top >= 4) {
      const matches = Array.from(container.querySelectorAll<HTMLElement>('[data-station-id]'))
        .filter((node) => boundsIntersect(bounds, node.getBoundingClientRect()))
        .map((node) => node.dataset.stationId)
        .filter((id): id is string => Boolean(id));
      if (matches.length) {
        setSelectedStationIds(new Set([...selectedStationIds, ...matches]));
        onSelectStation(matches[matches.length - 1]);
        onSelectEdge(null);
      }
    }
    setSelectionDrag(null);
  };

  return {
    selectedStationIds,
    setSelectedStationIds,
    selectionDrag,
    setSelectionDrag,
    commitMarqueeSelection,
  };
}
