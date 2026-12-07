import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { LintDiagnostic, PipelineLintReport } from '../utils/pipelineLinter';

interface DiagnosticsPopoverProps {
  report: PipelineLintReport;
  initialDiagnosticId?: string;
  onSelectDiagnostic: (diagnostic: LintDiagnostic) => void;
  onClose: () => void;
}

type FilterTab = 'all' | 'error' | 'warning' | 'info';

export function DiagnosticsPopover({
  report,
  initialDiagnosticId,
  onSelectDiagnostic,
  onClose,
}: DiagnosticsPopoverProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [focusedId, setFocusedId] = useState(initialDiagnosticId);
  const activeFocusedId = focusedId && report.diagnostics.some((d) => d.id === focusedId) ? focusedId : undefined;

  const filtered = useMemo(() => {
    if (activeFocusedId) return report.diagnostics.filter((d) => d.id === activeFocusedId);
    if (filter === 'all') return report.diagnostics;
    return report.diagnostics.filter((d) => d.severity === filter);
  }, [report.diagnostics, filter, activeFocusedId]);

  const targetActionLabel = (diagnostic: LintDiagnostic): string => {
    switch (diagnostic.target.kind) {
      case 'station':
        return 'Focus station';
      case 'edge':
        return 'Focus edge';
      case 'definition':
        return 'Fix markdown';
      case 'mcp':
        return 'Configure MCP';
      case 'workflow':
        return 'Open settings';
    }
  };

  return (
    <div
      role="dialog"
      data-canvas-overlay="true"
      aria-label="Pipeline diagnostics"
      data-testid="diagnostics-popover"
      className="absolute bottom-14 sm:bottom-16 left-3 right-3 sm:left-4 sm:right-auto sm:w-[410px] max-h-[60dvh] sm:max-h-[420px] z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl flex flex-col overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pipeline Diagnostics
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            {report.errorCount} {report.errorCount === 1 ? 'error' : 'errors'} ·{' '}
            {report.warningCount} {report.warningCount === 1 ? 'warning' : 'warnings'} ·{' '}
            {report.infoCount} info
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pipeline diagnostics"
          className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Segmented severity filter */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        {activeFocusedId && (
          <button type="button" onClick={() => setFocusedId(undefined)} className="mb-2 text-xs text-blue-700 dark:text-blue-400 underline">
            Show all diagnostics
          </button>
        )}
        <div
          role="tablist"
          aria-label="Filter diagnostics by severity"
          className="grid grid-cols-4 gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md"
        >
          {(
            [
              { id: 'all', label: 'All', count: report.diagnostics.length },
              { id: 'error', label: 'Errors', count: report.errorCount },
              { id: 'warning', label: 'Warnings', count: report.warningCount },
              { id: 'info', label: 'Info', count: report.infoCount },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => { setFocusedId(undefined); setFilter(tab.id); }}
                className={`py-1.5 px-1.5 text-xs font-medium rounded transition-colors inline-flex items-center justify-center gap-1 font-sans ${
                  active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-75">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Diagnostic rows / Empty nominal state */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="px-5 py-8 text-center space-y-2">
            <div className="w-9 h-9 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center">
              <CheckCircle2
                className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <p className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              {filter === 'all'
                ? 'All pipeline checks passed'
                : filter === 'error'
                  ? 'No errors detected'
                  : filter === 'warning'
                    ? 'No warnings detected'
                    : 'No info notices'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              Topology, station assignments, handoff conditions, and agent/skill frontmatter are clean.
            </p>
          </div>
        ) : (
          filtered.map((diag) => {
            const isError = diag.severity === 'error';
            const isWarning = diag.severity === 'warning';
            return (
              <button
                key={diag.id}
                type="button"
                onClick={() => onSelectDiagnostic(diag)}
                className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-start gap-2.5 group focus-visible:outline-none focus-visible:bg-blue-50/70 dark:focus-visible:bg-blue-950/50"
              >
                {isError ? (
                  <AlertCircle
                    className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : isWarning ? (
                  <AlertTriangle
                    className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Info
                    className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {diag.title}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0 opacity-85 group-hover:opacity-100">
                      {targetActionLabel(diag)}
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {diag.subjectName}
                  </p>
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug mt-1">
                    {diag.detail}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
