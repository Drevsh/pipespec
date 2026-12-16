import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FolderKanban,
  LayoutTemplate,
  Layers,
  Settings,
  Workflow,
  X,
} from 'lucide-react';
import type { WorkspaceView } from '../../components/TopBar';
import { getEditableKindLabel, type OpenEditorTab } from './editorTabs';
import { KindIcon } from './EditorSharedControls';

interface OpenEditorTabsBarProps {
  activeView: WorkspaceView;
  tabs: OpenEditorTab[];
  activeTabId: string | null;
  onSelectWorkspaceView: () => void;
  onSelectTab: (tabId: string) => void;
  onRequestCloseTab: (tab: OpenEditorTab) => void;
  onRequestCloseOtherTabs?: (keepTabId: string) => void;
  onRequestCloseAllTabs?: () => void;
}

const VIEW_META: Record<WorkspaceView, { label: string; Icon: typeof Workflow }> = {
  editor: { label: 'Pipeline Editor', Icon: Workflow },
  library: { label: 'Library', Icon: FolderKanban },
  workflows: { label: 'Workflows', Icon: LayoutTemplate },
  markdown: { label: 'Workflow Markdown', Icon: LayoutTemplate },
  workspaces: { label: 'Workspaces', Icon: Layers },
  security: { label: 'Settings', Icon: Settings },
};

export function OpenEditorTabsBar({
  activeView,
  tabs,
  activeTabId,
  onSelectWorkspaceView,
  onSelectTab,
  onRequestCloseTab,
  onRequestCloseOtherTabs,
  onRequestCloseAllTabs,
}: OpenEditorTabsBarProps) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) {
        setActionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsOpen]);

  useEffect(() => {
    if (tabs.length <= 1 && actionsOpen) {
      setActionsOpen(false);
    }
  }, [tabs.length, actionsOpen]);

  if (tabs.length === 0) return null;

  const currentViewMeta = VIEW_META[activeView] || VIEW_META.editor;
  const ViewIcon = currentViewMeta.Icon;
  const isWorkspaceActive = activeTabId === null;
  const showBulkActions =
    tabs.length > 1 && Boolean(onRequestCloseOtherTabs || onRequestCloseAllTabs);

  return (
    <div
      data-testid="open-editor-tabs-bar"
      className="shrink-0 h-10 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/90 px-2 sm:px-4 flex items-end justify-between gap-2"
    >
      <div
        role="tablist"
        aria-label="Open resource editor tabs"
        className="flex-1 min-w-0 flex items-end gap-1 overflow-x-auto overflow-y-hidden"
      >
        {/* Workspace anchor tab — visually distinct from closable definition tabs */}
        <button
          type="button"
          role="tab"
          aria-selected={isWorkspaceActive}
          onClick={onSelectWorkspaceView}
          data-testid="editor-tab-workspace-return"
          className={`h-8.5 px-3 -mb-px inline-flex items-center gap-1.5 text-xs font-semibold rounded-t-md border border-b-0 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            isWorkspaceActive
              ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 border-t-2 border-t-slate-900 dark:border-t-slate-100 text-slate-900 dark:text-slate-100'
              : 'bg-slate-200/70 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ViewIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{currentViewMeta.label}</span>
        </button>

        <div
          aria-hidden="true"
          className="h-4 w-px bg-slate-300 dark:bg-slate-700 self-center mx-1 shrink-0"
        />

        {/* Open Station / AI Agent / Skill / Policy editor tabs */}
        {tabs.map((tab) => {
          const isActive = activeTabId === tab.tabId;
          const kindLabel = getEditableKindLabel(tab.kind);
          return (
            <div
              key={tab.tabId}
              role="presentation"
              onMouseDown={(e) => {
                // Middle-click closes tab like an IDE/browser tab
                if (e.button === 1) {
                  e.preventDefault();
                  onRequestCloseTab(tab);
                }
              }}
              data-testid={`editor-tab-${tab.kind}`}
              className={`group h-8.5 -mb-px max-w-[240px] inline-flex items-center rounded-t-md border border-b-0 transition-colors shrink-0 ${
                isActive
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600 dark:border-t-blue-500 text-slate-900 dark:text-slate-100'
                  : 'bg-slate-50/70 dark:bg-slate-900/40 border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                title={`${kindLabel}: ${tab.title}${tab.isDirty ? ' (unsaved changes)' : ''}`}
                onClick={() => onSelectTab(tab.tabId)}
                className="h-full pl-2.5 pr-1.5 inline-flex items-center gap-1.5 text-xs font-medium min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 rounded-tl-md"
              >
                <KindIcon kind={tab.kind} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.title}</span>
                {tab.isDirty && (
                  <span
                    aria-label="Unsaved changes"
                    className="text-amber-600 dark:text-amber-400 font-bold leading-none shrink-0"
                  >
                    *
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={`Close ${tab.title} tab`}
                title="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestCloseTab(tab);
                }}
                className="mr-1 p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Right-pinned bulk tab actions when multiple definition tabs are open */}
      {showBulkActions && (
        <div ref={actionsRef} className="relative self-center shrink-0">
          <button
            type="button"
            data-testid="editor-tabs-actions-btn"
            aria-haspopup="menu"
            aria-expanded={actionsOpen}
            aria-label="Open tab actions"
            onClick={() => setActionsOpen((open) => !open)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span>{tabs.length} tabs</span>
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          </button>

          {actionsOpen && (
            <div
              role="menu"
              data-testid="editor-tabs-actions-menu"
              className="absolute right-0 top-full mt-1.5 w-44 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-40"
            >
              {activeTabId !== null && onRequestCloseOtherTabs && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="editor-tabs-close-others"
                  onClick={() => {
                    setActionsOpen(false);
                    onRequestCloseOtherTabs(activeTabId);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Close other tabs
                </button>
              )}
              {onRequestCloseAllTabs && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="editor-tabs-close-all"
                  onClick={() => {
                    setActionsOpen(false);
                    onRequestCloseAllTabs();
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  Close all tabs
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
