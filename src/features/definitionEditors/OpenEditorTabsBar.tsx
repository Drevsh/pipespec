import { FolderKanban, LayoutTemplate, Layers, Settings, Workflow, X } from 'lucide-react';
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
}: OpenEditorTabsBarProps) {
  if (tabs.length === 0) return null;

  const currentViewMeta = VIEW_META[activeView] || VIEW_META.editor;
  const ViewIcon = currentViewMeta.Icon;
  const isWorkspaceActive = activeTabId === null;

  return (
    <div
      role="tablist"
      aria-label="Open resource editor tabs"
      data-testid="open-editor-tabs-bar"
      className="shrink-0 h-10 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/90 px-2 sm:px-4 flex items-end gap-1 overflow-x-auto overflow-y-hidden"
    >
      {/* Anchor tab returning to the current workspace view */}
      <button
        type="button"
        role="tab"
        aria-selected={isWorkspaceActive}
        onClick={onSelectWorkspaceView}
        data-testid="editor-tab-workspace-return"
        className={`h-8.5 px-3 -mb-px inline-flex items-center gap-1.5 text-xs font-medium rounded-t-md border border-b-0 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          isWorkspaceActive
            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 border-t-2 border-t-blue-600 dark:border-t-blue-500 text-slate-900 dark:text-slate-100'
            : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <ViewIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{currentViewMeta.label}</span>
      </button>

      <div
        aria-hidden="true"
        className="h-4 w-px bg-slate-300 dark:bg-slate-700 self-center mx-1 shrink-0"
      />

      {/* Open Station / AI Agent / Skill editor tabs */}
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
  );
}
