import { useEffect, useRef } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';

interface WorkspaceSwitcherPopoverProps {
  workflows: SavedWorkflowRecord[];
  activeWorkflowId: string;
  hasLocalChanges?: boolean;
  reloading?: boolean;
  onSelectWorkflow: (id: string) => void;
  onDuplicateWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onOpenNewWorkflow: () => void;
  onReloadCurrentWorkflow?: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onClose: () => void;
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Saved';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function WorkspaceSwitcherPopover({
  workflows,
  activeWorkflowId,
  hasLocalChanges = false,
  reloading = false,
  onSelectWorkflow,
  onDuplicateWorkflow,
  onDeleteWorkflow,
  onOpenNewWorkflow,
  onReloadCurrentWorkflow,
  onExportBackup,
  onImportBackup,
  onClose,
}: WorkspaceSwitcherPopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Saved workflows switcher"
      data-testid="workspace-switcher-popover"
      className="absolute left-0 top-full mt-1.5 w-80 sm:w-96 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-40 overflow-hidden"
    >
      <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <FolderOpen className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            Saved Workflows
          </span>
        </div>
        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
          {workflows.length} {workflows.length === 1 ? 'workflow' : 'workflows'}
        </span>
      </div>

      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
        {workflows.map((record) => {
          const isActive = record.id === activeWorkflowId;
          const wf = record.state.workflow;
          const harnessLabel = getWorkflowHarnessLabel(wf.targetHarness || 'opencode');
          const stationCount = record.state.stations.length;
          const edgeCount = record.state.edges.length;

          return (
            <div
              key={record.id}
              className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                isActive
                  ? 'bg-blue-50/70 dark:bg-blue-950/35'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectWorkflow(record.id);
                  onClose();
                }}
                className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                <div className="flex items-center gap-1.5">
                  {isActive && (
                    <Check
                      className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`text-xs truncate ${
                      isActive
                        ? 'font-semibold text-blue-900 dark:text-blue-200'
                        : 'font-medium text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {wf.title || 'Untitled AI Pipeline'}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{harnessLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{stationCount} st</span>
                  <span aria-hidden="true">·</span>
                  <span>{edgeCount} ed</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(record.updatedAt)}</span>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onDuplicateWorkflow(record.id);
                    onClose();
                  }}
                  aria-label={`Duplicate workflow ${wf.title || 'Untitled'}`}
                  title="Duplicate workflow"
                  className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={workflows.length <= 1}
                  onClick={() => onDeleteWorkflow(record.id)}
                  aria-label={`Delete workflow ${wf.title || 'Untitled'}`}
                  title={
                    workflows.length <= 1
                      ? 'Cannot delete the only workflow'
                      : 'Delete workflow'
                  }
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-30 disabled:pointer-events-none rounded transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer actions */}
      <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="new-workflow-button"
          onClick={() => {
            onClose();
            onOpenNewWorkflow();
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
          New Workflow
        </button>

        <div className="flex items-center gap-1.5">
          {onReloadCurrentWorkflow && (
            <button
              type="button"
              data-testid="switcher-reload-workflow-btn"
              disabled={reloading}
              onClick={() => {
                onClose();
                onReloadCurrentWorkflow();
              }}
              title={
                hasLocalChanges
                  ? 'Discard local changes and reload current workflow'
                  : 'Reload current workflow and refresh catalog'
              }
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className={`w-3 h-3 ${reloading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {hasLocalChanges ? 'Discard' : 'Reload'}
            </button>
          )}
          <button
            type="button"
            onClick={onExportBackup}
            title="Download all saved workflows as a JSON snapshot"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            Backup
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Restore workflows from a PipeSpec workspace JSON snapshot"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            Restore
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportBackup(file);
                onClose();
              }
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
