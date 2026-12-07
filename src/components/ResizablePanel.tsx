import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

interface ResizablePanelProps {
  children: ReactNode;
  width: number;
  maxWidth: number;
  onWidthChange: (width: number) => void;
  side: 'library' | 'inspector';
  drawer?: boolean;
}

export function ResizablePanel({
  children,
  width,
  maxWidth,
  onWidthChange,
  side,
  drawer = false,
}: ResizablePanelProps) {
  const dragRef = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const minWidth = Math.min(240, maxWidth);
  const currentWidth = Math.min(maxWidth, Math.max(minWidth, width));
  const setWidth = (next: number) =>
    onWidthChange(Math.round(Math.min(maxWidth, Math.max(minWidth, next))));

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, width: currentWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId === event.pointerId) {
      const delta = event.clientX - drag.x;
      setWidth(drag.width + (side === 'library' ? delta : -delta));
    }
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number;
    if (event.key === 'ArrowLeft') next = currentWidth + (side === 'library' ? -16 : 16);
    else if (event.key === 'ArrowRight') next = currentWidth + (side === 'library' ? 16 : -16);
    else if (event.key === 'Home') next = minWidth;
    else if (event.key === 'End') next = maxWidth;
    else return;
    event.preventDefault();
    event.stopPropagation();
    setWidth(next);
  };

  return (
    <div
      className={`relative h-full shrink-0 ${drawer ? `bg-white dark:bg-slate-900 shadow-xl ${side === 'inspector' ? 'ml-auto' : ''}` : 'hidden xl:flex'}`}
      style={{ width: currentWidth }}
      onClick={drawer ? (event) => event.stopPropagation() : undefined}
    >
      {children}
      <div
        role="separator"
        aria-label={`Resize ${side}`}
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={currentWidth}
        aria-valuetext={`${Math.round(currentWidth)} pixels`}
        title={`Drag or use arrow keys to resize the ${side}`}
        tabIndex={0}
        data-testid={`${side}-resize-handle`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onKeyDown={handleKeyDown}
        className={`absolute inset-y-0 ${side === 'library' ? '-right-1.5' : '-left-1.5'} z-20 w-3 cursor-col-resize touch-none group focus-visible:outline-none`}
      >
        <div className="absolute inset-y-0 left-1.5 w-px bg-slate-300 dark:bg-slate-700 group-hover:w-1 group-hover:bg-blue-500/50 group-focus-visible:w-1 group-focus-visible:bg-blue-600" />
      </div>
    </div>
  );
}
