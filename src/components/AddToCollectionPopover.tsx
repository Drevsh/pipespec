import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FolderPlus, Layers, Lock, Search } from 'lucide-react';
import type { WorkflowCollection } from '../types/pipeline';

interface AddToCollectionPopoverProps {
  /** Workflows being added or toggled */
  targetWorkflowIds: string[];
  /** `'toggle'` for a single workflow row or Editor; `'add'` for bulk selection toolbar */
  mode: 'toggle' | 'add';
  collections: WorkflowCollection[];
  canContribute: boolean;
  canEditCollection?: (collectionId: string) => boolean;
  onAssignToCollection: (
    collectionId: string,
    workflowIds: string[],
    mode: 'toggle' | 'add',
  ) => Promise<boolean>;
  onCreateNewCollection: (initialWorkflowIds: string[]) => void;
  onRequestSignIn?: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  placement?: 'above' | 'below';
  title?: string;
  testId?: string;
}

export function AddToCollectionPopover({
  targetWorkflowIds,
  mode,
  collections,
  canContribute,
  canEditCollection,
  onAssignToCollection,
  onCreateNewCollection,
  onRequestSignIn,
  onClose,
  align = 'right',
  placement = 'below',
  title,
  testId = 'add-to-collection-popover',
}: AddToCollectionPopoverProps) {
  const [query, setQuery] = useState('');
  const [busyCollectionId, setBusyCollectionId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const boundary = containerRef.current?.parentElement ?? containerRef.current;
      if (boundary && !boundary.contains(e.target as Node | null)) {
        onCloseRef.current();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, []);

  const sortedCollections = useMemo(
    () =>
      [...collections].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      ),
    [collections],
  );

  const filteredCollections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedCollections;
    return sortedCollections.filter(
      (col) =>
        col.name.toLowerCase().includes(q) ||
        col.slug.toLowerCase().includes(q) ||
        (col.description || '').toLowerCase().includes(q),
    );
  }, [sortedCollections, query]);

  const editableCollections = useMemo(
    () =>
      canContribute
        ? filteredCollections.filter((col) =>
            canEditCollection ? canEditCollection(col.id) : true,
          )
        : [],
    [canContribute, filteredCollections, canEditCollection],
  );

  const readOnlyCollections = useMemo(
    () =>
      filteredCollections.filter(
        (col) => !canContribute || (canEditCollection ? !canEditCollection(col.id) : false),
      ),
    [canContribute, filteredCollections, canEditCollection],
  );

  const handleSelectCollection = async (collectionId: string) => {
    if (busyCollectionId || targetWorkflowIds.length === 0) return;
    setBusyCollectionId(collectionId);
    try {
      const ok = await onAssignToCollection(collectionId, targetWorkflowIds, mode);
      if (ok && mode === 'add') {
        onClose();
      }
    } finally {
      setBusyCollectionId(null);
    }
  };

  const countIncluded = (col: WorkflowCollection): number => {
    const set = new Set(col.workflowIds);
    return targetWorkflowIds.filter((id) => set.has(id)).length;
  };

  const heading =
    title ||
    (mode === 'add'
      ? `Add ${targetWorkflowIds.length} ${targetWorkflowIds.length === 1 ? 'workflow' : 'workflows'} to collection`
      : 'Collections');

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={heading}
      data-testid={testId}
      className={`absolute ${
        align === 'left' ? 'left-0' : 'right-0'
      } ${placement === 'above' ? 'bottom-full mb-1.5' : 'mt-1.5'} w-64 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-40 overflow-hidden`}
    >
      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
          <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="truncate">{heading}</span>
        </span>
      </div>

      {collections.length > 5 && (
        <div className="p-2 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter collections..."
              aria-label="Filter collections"
              className="w-full pl-7 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      )}

      <div className="max-h-56 overflow-y-auto p-1.5 space-y-1">
        {collections.length === 0 ? (
          <p className="px-2 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
            No saved collections yet.
          </p>
        ) : filteredCollections.length === 0 ? (
          <p className="px-2 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
            No matching collections.
          </p>
        ) : (
          <>
            {editableCollections.map((col) => {
              const includedCount = countIncluded(col);
              const allIn =
                targetWorkflowIds.length > 0 && includedCount === targetWorkflowIds.length;
              const partialIn = includedCount > 0 && !allIn;
              const isBusy = busyCollectionId === col.id;

              return (
                <button
                  key={col.id}
                  type="button"
                  disabled={Boolean(busyCollectionId) || (mode === 'add' && allIn)}
                  onClick={() => void handleSelectCollection(col.id)}
                  className={`w-full px-2 py-1.5 rounded text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                    allIn
                      ? 'bg-blue-50/70 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 hover:bg-blue-100/70 dark:hover:bg-blue-950/60'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  } disabled:opacity-60`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                        allIn
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : partialIn
                            ? 'bg-blue-100 dark:bg-blue-900/60 border-blue-400 text-blue-700 dark:text-blue-300'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                      aria-hidden="true"
                    >
                      {allIn && <Check className="w-2.5 h-2.5" />}
                      {partialIn && <span className="w-1.5 h-0.5 bg-current rounded-full" />}
                    </span>
                    <span className="font-medium truncate">{col.name}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 shrink-0">
                    {isBusy
                      ? 'Saving...'
                      : mode === 'add' && allIn
                        ? 'All in'
                        : mode === 'add' && partialIn
                          ? `${includedCount}/${targetWorkflowIds.length} in`
                          : `${col.workflowIds.length}`}
                  </span>
                </button>
              );
            })}

            {readOnlyCollections.length > 0 && (
              <div
                className={
                  editableCollections.length > 0
                    ? 'pt-1 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5'
                    : 'space-y-0.5'
                }
              >
                {editableCollections.length > 0 && (
                  <div className="px-2 py-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                    Other collections (read-only)
                  </div>
                )}
                {readOnlyCollections.map((col) => {
                  const includedCount = countIncluded(col);
                  const allIn =
                    targetWorkflowIds.length > 0 && includedCount === targetWorkflowIds.length;
                  const partialIn = includedCount > 0 && !allIn;
                  return (
                    <div
                      key={col.id}
                      title={
                        canContribute
                          ? 'Only the creator can edit this collection'
                          : 'Sign in with Google to manage collections'
                      }
                      className="px-2 py-1.5 rounded text-xs flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                            allIn
                              ? 'border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                          aria-hidden="true"
                        >
                          {allIn && <Check className="w-2.5 h-2.5" />}
                          {partialIn && <span className="w-1.5 h-0.5 bg-current rounded-full" />}
                        </span>
                        <span className="truncate">{col.name}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[10.5px] text-slate-400 shrink-0">
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                        {mode === 'add' && partialIn
                          ? `${includedCount}/${targetWorkflowIds.length}`
                          : col.workflowIds.length}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
        {canContribute ? (
          <button
            type="button"
            data-testid={`${testId}-new-btn`}
            onClick={() => {
              onClose();
              onCreateNewCollection(targetWorkflowIds);
            }}
            className="w-full px-2.5 py-1.5 rounded text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-1.5 transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            New Collection...
          </button>
        ) : (
          <button
            type="button"
            data-testid={`${testId}-signin-btn`}
            onClick={() => {
              onClose();
              onRequestSignIn?.();
            }}
            className="w-full px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
          >
            <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
            Sign in to manage collections
          </button>
        )}
      </div>
    </div>
  );
}
