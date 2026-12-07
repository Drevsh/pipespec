import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface CanvasMenuItem {
  label: string;
  action: () => void;
  disabled?: boolean;
}

interface CanvasContextMenuProps {
  x: number;
  y: number;
  items: CanvasMenuItem[];
  onClose: () => void;
}

export function CanvasContextMenu({ x, y, items, onClose }: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x, y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const viewport = menu?.parentElement;
    if (!menu || !viewport) return;
    setPosition({
      x: Math.max(0, Math.min(x, viewport.clientWidth - menu.offsetWidth)),
      y: Math.max(0, Math.min(y, viewport.clientHeight - menu.offsetHeight)),
    });
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas context menu"
      data-canvas-overlay="true"
      data-testid="canvas-context-menu"
      style={{ left: position.x, top: position.y }}
      className="absolute z-40 min-w-48 max-h-full overflow-y-auto p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-xl"
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          menuRef.current?.parentElement?.focus();
          onClose();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0
          : event.key === 'End' ? buttons.length - 1
            : event.key === 'ArrowDown' ? (index + 1) % buttons.length
              : (index - 1 + buttons.length) % buttons.length;
        buttons[next].focus();
      }}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.action();
          }}
          className="block w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none disabled:opacity-40"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
