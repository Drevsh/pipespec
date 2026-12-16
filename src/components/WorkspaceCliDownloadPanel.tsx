import { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { buildWorkspaceCliCommands } from '../utils/workspaceCliCommands';

type ShellKind = 'bash' | 'powershell';
type CommandMode = 'interactive' | 'direct';

interface WorkspaceCliDownloadPanelProps {
  /** Optional workspace slug to pre-fill a direct non-interactive command. */
  workspaceSlug?: string;
  /** Optional workspace display name for contextual copy. */
  workspaceName?: string;
  /** Optional harness override (e.g. opencode, claude-code, github-copilot, generic). */
  harness?: string;
  /** Compact variant used inside Workspaces list/detail views. */
  compact?: boolean;
  /** Optional notification callback for clipboard feedback. */
  onNotify?: (message: string) => void;
}

export function WorkspaceCliDownloadPanel({
  workspaceSlug,
  workspaceName,
  harness,
  compact = false,
  onNotify,
}: WorkspaceCliDownloadPanelProps) {
  const [shell, setShell] = useState<ShellKind>('bash');
  const [mode, setMode] = useState<CommandMode>(workspaceSlug ? 'direct' : 'interactive');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const commands = useMemo(
    () => buildWorkspaceCliCommands(origin, { workspaceSlug, harness }),
    [origin, workspaceSlug, harness],
  );

  const activeCommand =
    shell === 'bash'
      ? mode === 'direct'
        ? commands.bashDirect
        : commands.bashInteractive
      : mode === 'direct'
        ? commands.powershellDirect
        : commands.powershellInteractive;

  const downloadUrl =
    shell === 'bash' ? commands.bashDownloadUrl : commands.powershellDownloadUrl;
  const downloadFilename =
    shell === 'bash' ? 'download-workspace.sh' : 'download-workspace.ps1';

  const copyCommand = async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(activeCommand);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = activeCommand;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        copied = true;
      } finally {
        document.body.removeChild(textarea);
      }
    }
    if (copied) {
      const key = `${shell}-${mode}`;
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
      onNotify?.(
        `Copied ${shell === 'bash' ? 'Bash' : 'PowerShell'} workspace download command`,
      );
    }
  };

  const isCopied = copiedKey === `${shell}-${mode}`;

  return (
    <section
      aria-labelledby={workspaceSlug ? 'workspace-cli-direct-heading' : 'workspace-cli-heading'}
      data-testid={workspaceSlug ? 'workspace-cli-direct-panel' : 'workspace-cli-panel'}
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <h2
            id={workspaceSlug ? 'workspace-cli-direct-heading' : 'workspace-cli-heading'}
            className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            {workspaceSlug
              ? `Pull "${workspaceName || workspaceSlug}" via CLI`
              : 'CLI Workspace Downloader (Bash & PowerShell)'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {workspaceSlug
              ? 'Download and unzip this workspace directly into your current directory using Bash or PowerShell.'
              : 'Run interactively to choose a workspace and export harness, download its ZIP bundle, and unzip directly into your current directory.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Shell runtime"
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950"
          >
            <button
              type="button"
              role="tab"
              aria-selected={shell === 'bash'}
              data-testid="cli-shell-bash"
              onClick={() => setShell('bash')}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                shell === 'bash'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Bash
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shell === 'powershell'}
              data-testid="cli-shell-powershell"
              onClick={() => setShell('powershell')}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                shell === 'powershell'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              PowerShell
            </button>
          </div>

          <a
            href={downloadUrl}
            download={downloadFilename}
            data-testid={`cli-download-${shell}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloadFilename}
          </a>
        </div>
      </div>

      {/* Mode selector: interactive picker vs direct flags */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            data-testid="cli-mode-interactive"
            onClick={() => setMode('interactive')}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
              mode === 'interactive'
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Interactive prompt
          </button>
          <button
            type="button"
            data-testid="cli-mode-direct"
            onClick={() => setMode('direct')}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
              mode === 'direct'
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {workspaceSlug ? 'Direct (this workspace)' : 'Non-interactive flags'}
          </button>
        </div>

        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {shell === 'bash'
            ? 'Optional: --dir <path> --force --list · $PIPESPEC_API_KEY'
            : 'Optional: -OutDir <path> -Force -List · $env:PIPESPEC_API_KEY'}
        </span>
      </div>

      {/* Copyable command block */}
      <div className="relative">
        <pre
          data-testid="cli-command-code"
          className="p-3.5 pr-20 text-xs font-mono bg-slate-950 text-slate-100 rounded-lg overflow-x-auto border border-slate-800"
        >
          <code>{activeCommand}</code>
        </pre>
        <button
          type="button"
          data-testid="cli-copy-command"
          onClick={() => void copyCommand()}
          className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md border border-slate-700"
        >
          {isCopied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>
    </section>
  );
}
