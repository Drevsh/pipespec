import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CornerDownLeft,
  FolderKanban,
  Layers,
  LayoutGrid,
  Search,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import {
  COMMAND_GROUP_LABELS,
  COMMAND_GROUP_ORDER,
  filterPaletteCommands,
  type CommandAction,
  type CommandGroup,
  type PaletteCommand,
} from '../utils/commandPalette';

interface CommandPaletteModalProps {
  commands: PaletteCommand[];
  onExecute: (action: CommandAction) => void;
  onClose: () => void;
}

function renderCommandIcon(command: PaletteCommand) {
  switch (command.action.type) {
    case 'place-station':
      return <Layers className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
    case 'toggle-station-def':
      return command.action.kind === 'agent' ? (
        <Bot className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
      ) : (
        <Sparkles className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
      );
    case 'switch-workflow':
      return <Workflow className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />;
    case 'auto-layout':
    case 'fit-view':
    case 'toggle-snap':
      return <LayoutGrid className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    default:
      return <FolderKanban className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
  }
}

export function CommandPaletteModal({
  commands,
  onExecute,
  onClose,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(
    () => filterPaletteCommands(commands, query),
    [commands, query],
  );

  // Organize into sections when query is empty; flat relevance order when searching
  const sections = useMemo(() => {
    if (query.trim()) {
      return [{ id: 'results' as const, title: `Matches (${filtered.length})`, items: filtered }];
    }
    const grouped: { id: CommandGroup; title: string; items: PaletteCommand[] }[] = [];
    for (const group of COMMAND_GROUP_ORDER) {
      const items = filtered.filter((c) => c.group === group);
      if (items.length > 0) {
        grouped.push({ id: group, title: COMMAND_GROUP_LABELS[group], items });
      }
    }
    return grouped;
  }, [filtered, query]);

  const flatItems = useMemo(
    () => sections.flatMap((s) => s.items),
    [sections],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-command-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const runCommand = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    onExecute(cmd.action);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatItems.length === 0 ? 0 : (prev + 1) % flatItems.length,
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatItems.length === 0
          ? 0
          : (prev - 1 + flatItems.length) % flatItems.length,
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      runCommand(flatItems[activeIndex]);
    }
  };

  let runningIndex = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Command Palette"
      data-testid="command-palette-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[72dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
          <Search
            className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Place station, assign skill, switch workflow, or run action..."
            aria-label="Search commands"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex items-center justify-center w-7 h-7 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Command Results */}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Available commands"
          className="flex-1 min-h-0 overflow-y-auto py-1.5"
        >
          {flatItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No commands match <span className="font-mono text-slate-800 dark:text-slate-200">"{query}"</span>.
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.id} className="py-1">
                <div className="px-3.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  {section.title}
                </div>
                {section.items.map((cmd) => {
                  const idx = runningIndex;
                  runningIndex += 1;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-command-index={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => runCommand(cmd)}
                      className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 transition-colors ${
                        isActive
                          ? 'bg-blue-50/90 dark:bg-blue-950/60 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {renderCommandIcon(cmd)}
                        <span className="min-w-0">
                          <span className="block text-xs font-medium truncate">
                            {cmd.label}
                          </span>
                          {cmd.subtitle && (
                            <span className="block text-[11px] text-slate-400 dark:text-slate-500 truncate">
                              {cmd.subtitle}
                            </span>
                          )}
                        </span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {cmd.shortcut && (
                          <kbd className="px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                            {cmd.shortcut}
                          </kbd>
                        )}
                        {isActive && (
                          <CornerDownLeft
                            className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Legend */}
        <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
          <span className="font-mono">↑↓ Navigate · ↵ Run · Esc Close</span>
          <span className="font-mono tabular-nums">{flatItems.length} commands</span>
        </div>
      </div>
    </div>
  );
}
