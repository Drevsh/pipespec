import { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Plus, Search, X } from 'lucide-react';
import type { MarkdownDefinition } from '../../types/pipeline';

interface QuickAddStationPopoverProps {
  clientX: number;
  clientY: number;
  sourceLabel: string;
  stationDefinitions: MarkdownDefinition[];
  onPickStation: (definitionId: string) => void;
  onCreateNewStation?: () => void;
  onClose: () => void;
}

export function QuickAddStationPopover({
  clientX,
  clientY,
  sourceLabel,
  stationDefinitions,
  onPickStation,
  onCreateNewStation,
  onClose,
}: QuickAddStationPopoverProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stationDefinitions;
    return stationDefinitions.filter(
      (def) =>
        def.name.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [stationDefinitions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [onClose]);

  const popoverW = 264;
  const popoverH = 310;
  const left =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(clientX, window.innerWidth - popoverW - 12))
      : clientX;
  const top =
    typeof window !== 'undefined'
      ? Math.max(12, Math.min(clientY, window.innerHeight - popoverH - 12))
      : clientY;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={`Add and connect station from ${sourceLabel}`}
      data-testid="quick-add-station-popover"
      data-canvas-overlay="true"
      style={{ left, top, width: popoverW }}
      className="fixed z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl overflow-hidden pointer-events-auto"
    >
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
            Connect to new station
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            From {sourceLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel quick-add station"
          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="p-2 border-b border-slate-100 dark:border-slate-800">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((idx) => (filtered.length > 0 ? (idx + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length > 0 ? (idx - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                onPickStation(filtered[activeIndex].id);
              }
            }}
            placeholder="Filter stations..."
            aria-label="Filter stations to place and connect"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      <div
        data-canvas-scroll="true"
        className="max-h-52 overflow-y-auto py-1 divide-y divide-slate-100 dark:divide-slate-800/70"
      >
        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-[11.5px] text-slate-500 dark:text-slate-400">
            No matching stations found.
          </div>
        ) : (
          filtered.map((def, idx) => (
            <button
              key={def.id}
              type="button"
              data-testid={`quick-add-station-${def.id}`}
              onClick={() => onPickStation(def.id)}
              onMouseEnter={() => setActiveIndex(idx)}
              className={`w-full px-3 py-2 text-left flex items-start gap-2 transition-colors ${
                idx === activeIndex
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-950 dark:text-blue-100'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <Boxes
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">{def.name}</div>
                {def.description && (
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {def.description}
                  </div>
                )}
              </div>
            </button>
          ))
        )}
      </div>

      {onCreateNewStation && (
        <div className="p-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateNewStation();
            }}
            className="w-full px-2.5 py-1.5 rounded text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New station template
          </button>
        </div>
      )}
    </div>
  );
}
