import {
  Download,
  FolderKanban,
  HelpCircle,
  LayoutTemplate,
  Layers,
  Moon,
  Settings,
  Sun,
  Upload,
  Workflow,
} from 'lucide-react';

import type { CloudSyncStatus } from '../hooks/useCloudWorkspaceSync';
import { CloudAccountMenu } from './CloudAccountMenu';

export type WorkspaceView = 'editor' | 'markdown' | 'library' | 'workflows' | 'workspaces' | 'security';

interface TopBarProps {
  activeView: WorkspaceView;
  hasActiveEditorTab?: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenTour: () => void;
  hasSeenTour: boolean;
  cloudSyncStatus: CloudSyncStatus;
  cloudError: string | null;
  lastSyncedAt: string | null;
  onPublishCurrentWorkflow: () => Promise<void>;
  onReloadCatalog: () => Promise<void>;
}

const NAV_ITEMS: {
  id: WorkspaceView;
  label: string;
  mobileLabel: string;
  Icon: typeof Workflow;
}[] = [
  { id: 'editor', label: 'Editor', mobileLabel: 'Editor', Icon: Workflow },
  { id: 'library', label: 'Library', mobileLabel: 'Library', Icon: FolderKanban },
  { id: 'workflows', label: 'Workflows', mobileLabel: 'Workflows', Icon: LayoutTemplate },
  { id: 'workspaces', label: 'Workspaces', mobileLabel: 'Workspaces', Icon: Layers },
  { id: 'security', label: 'Settings', mobileLabel: 'Settings', Icon: Settings },
];

export function TopBar({
  activeView,
  hasActiveEditorTab = false,
  isDark,
  onToggleTheme,
  onSelectView,
  onOpenImport,
  onOpenExport,
  onOpenTour,
  hasSeenTour,
  cloudSyncStatus,
  cloudError,
  lastSyncedAt,
  onPublishCurrentWorkflow,
  onReloadCatalog,
}: TopBarProps) {
  return (
    <header className="h-12 md:h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 md:px-6 flex items-center justify-between gap-3 lg:gap-8">
      {/* Zone 1: Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('editor')}
        className="font-display text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 min-h-[40px] inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        PipeSpec
      </button>

      {/* Zone 2: Clean single-line navigation links (tablet & desktop) */}
      <nav aria-label="Workspace views" className="hidden md:flex items-center gap-3 lg:gap-6 h-full">
        {NAV_ITEMS.map((item) => {
          const isActive =
            !hasActiveEditorTab &&
            (activeView === item.id || (activeView === 'markdown' && item.id === 'workflows'));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700 dark:bg-blue-500"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Theme toggle + Import + Primary Export action */}
      <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenTour}
          aria-label={hasSeenTour ? 'Replay editor tour' : 'Take the editor tour'}
          title={hasSeenTour ? 'Replay editor tour' : 'Take the editor tour'}
          className="inline-flex items-center justify-center w-9 h-9 md:w-8 md:h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-pressed={isDark}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center justify-center w-9 h-9 md:w-8 md:h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {isDark ? (
            <Sun className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-testid="topbar-import-button"
          onClick={onOpenImport}
          aria-label="Import workflow or bundle"
          className="inline-flex items-center gap-1.5 px-2.5 md:px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden min-[400px]:inline md:hidden lg:inline">Import</span>
        </button>

        <CloudAccountMenu
          cloudSyncStatus={cloudSyncStatus}
          cloudError={cloudError}
          lastSyncedAt={lastSyncedAt}
          onPublishCurrentWorkflow={onPublishCurrentWorkflow}
          onReloadCatalog={onReloadCatalog}
        />

        <button
          type="button"
          onClick={onOpenExport}
          data-tour="export-button"
          aria-label="Export Bundle"
          className="inline-flex items-center gap-1.5 md:gap-2 px-3 md:px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 focus-visible:ring-blue-700"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Export Bundle</span>
          <span className="hidden min-[400px]:inline md:hidden">Export</span>
        </button>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeView: WorkspaceView;
  hasActiveEditorTab?: boolean;
  onSelectView: (view: WorkspaceView) => void;
}

export function MobileBottomNav({
  activeView,
  hasActiveEditorTab = false,
  onSelectView,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile workspace navigation"
      className="md:hidden shrink-0 h-14 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-5 items-center px-1"
    >
      {NAV_ITEMS.map(({ id, mobileLabel, Icon }) => {
        const isActive =
          !hasActiveEditorTab &&
          (activeView === id || (activeView === 'markdown' && id === 'workflows'));
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectView(id)}
            aria-current={isActive ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              isActive
                ? 'text-blue-700 dark:text-blue-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[11px] leading-tight whitespace-nowrap">
              {mobileLabel}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
