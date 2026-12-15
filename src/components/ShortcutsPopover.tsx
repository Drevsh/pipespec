import { Keyboard, X } from 'lucide-react';

interface ShortcutsPopoverProps {
  onClose: () => void;
}

function getModifierLabel(): string {
  if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
    return '⌘';
  }
  return 'Ctrl';
}

export function ShortcutsPopover({ onClose }: ShortcutsPopoverProps) {
  const mod = getModifierLabel();

  const groups: { title: string; items: { label: string; keys: string[] }[] }[] = [
    {
      title: 'History',
      items: [
        { label: 'Undo last action', keys: [mod, 'Z'] },
        { label: 'Redo action', keys: [mod, 'Shift', 'Z'] },
      ],
    },
    {
      title: 'Selection & Stations',
      items: [
        { label: 'Rename station inline', keys: ['Double click'] },
        { label: 'Add or remove station selection', keys: ['Shift', 'Click'] },
        { label: 'Select stations in an area', keys: ['Shift', 'Drag canvas'] },
        { label: 'Move selected stations', keys: ['Drag station'] },
        { label: 'Copy selected station(s)', keys: [mod, 'C'] },
        { label: 'Paste copied station(s)', keys: [mod, 'V'] },
        { label: 'Duplicate selected station', keys: [mod, 'D'] },
        { label: 'Delete station or edge', keys: ['Del'] },
        { label: 'Fine nudge station (8px)', keys: ['Arrows'] },
        { label: 'Coarse nudge station (24px)', keys: ['Shift', 'Arrows'] },
      ],
    },
    {
      title: 'Canvas & Navigation',
      items: [
        { label: 'Open command palette', keys: [mod, 'K'] },
        { label: 'Toggle left Library', keys: ['['] },
        { label: 'Toggle right Inspector', keys: [']'] },
        { label: 'Toggle snap to 24px grid', keys: ['G'] },
        { label: 'Fit pipeline to view', keys: ['0'] },
        { label: 'Zoom in / out', keys: ['=', '-'] },
        { label: 'Zoom at pointer', keys: ['Mouse wheel'] },
        { label: 'Open context menu', keys: ['Right click'] },
        { label: 'Deselect or cancel connect', keys: ['Esc'] },
        { label: 'Toggle this reference', keys: ['?'] },
      ],
    },
  ];

  return (
    <div
      role="dialog"
      data-canvas-overlay="true"
      aria-label="Canvas keyboard shortcuts"
      data-testid="shortcuts-popover"
      className="absolute bottom-14 sm:bottom-16 left-3 right-3 sm:left-auto sm:right-4 sm:w-[320px] z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden pointer-events-auto"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Canvas Shortcuts
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close keyboard shortcuts"
          className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 space-y-4 max-h-[60dvh] overflow-y-auto">
        {groups.map((group) => (
          <div key={group.title}>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
              {group.title}
            </div>
            <ul className="space-y-1.5">
              {group.items.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300"
                >
                  <span>{item.label}</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {item.keys.map((k, idx) => (
                      <kbd
                        key={`${item.label}-${k}-${idx}`}
                        className="px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
