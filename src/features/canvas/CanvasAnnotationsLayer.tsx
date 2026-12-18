import { useEffect, useRef, useState } from 'react';
import type { CanvasPhaseFrame, CanvasStickyNote, CanvasStation } from '../../types/pipeline';
import {
  DEFAULT_STATION_HEIGHT,
  getStationWidth,
} from './canvasGeometry';
import {
  MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH,
  MAX_CANVAS_STICKY_NOTE_LENGTH,
} from '../../utils/canvasAnnotations';

export interface CanvasPhaseFrameBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getCanvasPhaseFrameBounds(
  frame: CanvasPhaseFrame,
  stationsById: ReadonlyMap<string, CanvasStation>,
  stationHeights: Readonly<Record<string, number>>,
): CanvasPhaseFrameBounds | null {
  const stations = frame.stationIds
    .map((id) => stationsById.get(id))
    .filter((station): station is CanvasStation => Boolean(station));
  if (stations.length === 0) return null;

  const left = Math.min(...stations.map((station) => station.x));
  const top = Math.min(...stations.map((station) => station.y));
  const right = Math.max(...stations.map(
    (station) => station.x + getStationWidth(station),
  ));
  const bottom = Math.max(...stations.map(
    (station) => station.y + (stationHeights[station.id] || DEFAULT_STATION_HEIGHT),
  ));

  return {
    x: left - 24,
    y: top - 48,
    width: right - left + 48,
    height: bottom - top + 72,
  };
}

interface CanvasPhaseFrameCardProps {
  frame: CanvasPhaseFrame;
  bounds: CanvasPhaseFrameBounds;
  isDark: boolean;
  onRename?: (frameId: string, label: string) => void;
}

export function CanvasPhaseFrameCard({
  frame,
  bounds,
  isDark,
  onRename,
}: CanvasPhaseFrameCardProps) {
  const [label, setLabel] = useState(frame.label);

  useEffect(() => setLabel(frame.label), [frame.label]);

  return (
    <div
      data-phase-frame-id={frame.id}
      data-testid={`canvas-phase-frame-${frame.id}`}
      className={`absolute rounded-2xl border-2 border-dashed ${
        isDark ? 'border-indigo-400/60 bg-indigo-400/[0.04]' : 'border-indigo-400/60 bg-indigo-100/20'
      }`}
      style={{
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
        pointerEvents: 'none',
      }}
    >
      <div
        data-canvas-overlay="true"
        className={`pointer-events-auto absolute -top-8 left-2 flex max-w-[calc(100%-1rem)] items-center rounded-md px-2 py-1 shadow-sm ${
          isDark ? 'bg-slate-900 text-indigo-200' : 'bg-white text-indigo-800'
        }`}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <input
          aria-label="Phase frame label"
          value={label}
          maxLength={MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH}
          disabled={!onRename}
          onChange={(event) => setLabel(event.target.value)}
          onBlur={() => onRename?.(frame.id, label)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setLabel(frame.label);
              event.currentTarget.blur();
            }
          }}
          className="w-full min-w-20 bg-transparent text-xs font-semibold outline-none"
        />
      </div>
    </div>
  );
}

interface CanvasStickyNoteCardProps {
  note: CanvasStickyNote;
  zoom: number;
  isDark: boolean;
  autoFocus: boolean;
  onUpdate?: (noteId: string, patch: Partial<Pick<CanvasStickyNote, 'text' | 'x' | 'y'>>) => void;
}

export function CanvasStickyNoteCard({
  note,
  zoom,
  isDark,
  autoFocus,
  onUpdate,
}: CanvasStickyNoteCardProps) {
  const [text, setText] = useState(note.text);
  const [position, setPosition] = useState({ x: note.x, y: note.y });
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => setText(note.text), [note.text]);
  useEffect(() => setPosition({ x: note.x, y: note.y }), [note.x, note.y]);
  useEffect(() => {
    if (autoFocus) {
      textAreaRef.current?.focus();
      textAreaRef.current?.select();
    }
  }, [autoFocus]);

  const finishDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    onUpdate?.(note.id, { x: drag.x, y: drag.y });
  };

  return (
    <div
      data-sticky-note-id={note.id}
      data-canvas-overlay="true"
      data-testid={`canvas-sticky-note-${note.id}`}
      className={`absolute z-10 w-56 overflow-hidden rounded-lg border shadow-lg ${
        isDark
          ? 'border-amber-700 bg-amber-950 text-amber-50 shadow-black/30'
          : 'border-amber-300 bg-amber-50 text-amber-950 shadow-amber-900/10'
      }`}
      style={{ left: position.x, top: position.y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={`cursor-move select-none px-3 py-2 text-xs font-semibold ${
          isDark ? 'bg-amber-900/60' : 'bg-amber-200/70'
        }`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            pointerId: event.pointerId,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startX: position.x,
            startY: position.y,
            x: position.x,
            y: position.y,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          drag.x = Math.round(drag.startX + (event.clientX - drag.startClientX) / zoom);
          drag.y = Math.round(drag.startY + (event.clientY - drag.startClientY) / zoom);
          setPosition({ x: drag.x, y: drag.y });
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        Sticky note
      </div>
      <textarea
        ref={textAreaRef}
        aria-label="Sticky note text"
        value={text}
        maxLength={MAX_CANVAS_STICKY_NOTE_LENGTH}
        disabled={!onUpdate}
        rows={5}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onUpdate?.(note.id, { text })}
        className="block min-h-28 w-full resize-y bg-transparent px-3 py-2 text-sm leading-5 outline-none placeholder:text-amber-700/60"
      />
    </div>
  );
}
