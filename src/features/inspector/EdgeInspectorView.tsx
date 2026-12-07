import { ArrowRight, Info, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  CanvasStation,
  EdgeConditionType,
  PipelineEdge,
} from '../../types/pipeline';

interface EdgeInspectorViewProps {
  edge: PipelineEdge;
  stationMap: Map<string, CanvasStation>;
  onUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  onDeleteEdge: (edgeId: string) => void;
}

const TRANSITION_OPTIONS: { id: EdgeConditionType; label: string }[] = [
  { id: 'default', label: 'Standard' },
  { id: 'on-pass', label: 'On Pass' },
  { id: 'on-fail', label: 'On Fail' },
  { id: 'retry', label: 'Retry Loop' },
];

export function EdgeInspectorView({
  edge,
  stationMap,
  onUpdateEdge,
  onDeleteEdge,
}: EdgeInspectorViewProps) {
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      <div className="space-y-2">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Connection Transition
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
          <strong className="text-slate-900 dark:text-slate-100">
            {stationMap.get(edge.sourceId)?.label || edge.sourceId}
          </strong>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          <strong className="text-slate-900 dark:text-slate-100">
            {stationMap.get(edge.targetId)?.label || edge.targetId}
          </strong>
        </p>
      </div>

      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          Transition Type
          <span
            title="Retry Loops allow bounded feedback back to an earlier station without causing a cycle error."
            aria-label="Retry Loops allow bounded feedback back to an earlier station without causing a cycle error."
            className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
          >
            <Info className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </span>
        <div
          role="radiogroup"
          aria-label="Edge transition condition"
          className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
        >
          {TRANSITION_OPTIONS.map((opt) => {
            const active = (edge.conditionType || 'default') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                title={
                  opt.id === 'retry'
                    ? 'Retry Loops allow bounded feedback back to an earlier station without causing a cycle error.'
                    : undefined
                }
                onClick={() =>
                  onUpdateEdge(edge.id, {
                    conditionType: opt.id,
                    maxRetries:
                      opt.id === 'retry' ? edge.maxRetries || 2 : edge.maxRetries,
                  })
                }
                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {edge.conditionType === 'retry' && (
        <div className="p-3 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry Loop Limit
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="edge-max-retries-input"
              className="text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              Max Retries
            </label>
            <input
              id="edge-max-retries-input"
              type="number"
              min={1}
              max={10}
              value={edge.maxRetries ?? 2}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                onUpdateEdge(edge.id, {
                  maxRetries: Number.isNaN(parsed) ? 0 : Math.min(10, Math.max(0, parsed)),
                });
              }}
              className="w-20 px-2.5 py-1 font-mono tabular-nums text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              attempts before escalation
            </span>
          </div>
        </div>
      )}

      <div>
        <label
          htmlFor="edge-label-input"
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          Handoff Condition or Artifact Label
        </label>
        <input
          id="edge-label-input"
          type="text"
          value={edge.label || ''}
          onChange={(e) => onUpdateEdge(edge.id, { label: e.target.value })}
          placeholder="e.g. spec.md approved, tests passing"
          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
        />
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(edge.requiresApproval)}
            onChange={(e) =>
              onUpdateEdge(edge.id, { requiresApproval: e.target.checked })
            }
            className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
          />
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            Human Approval Gate
          </span>
        </label>

        {edge.requiresApproval && (
          <div>
            <label
              htmlFor="edge-approval-prompt"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Approval Prompt (optional)
            </label>
            <textarea
              id="edge-approval-prompt"
              rows={2}
              value={edge.approvalPrompt || ''}
              onChange={(e) =>
                onUpdateEdge(edge.id, { approvalPrompt: e.target.value })
              }
              placeholder="e.g. Confirm API contracts before coding"
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 resize-y"
            />
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onDeleteEdge(edge.id)}
          className="w-full py-2 px-3 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 rounded-md transition-colors flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          Delete Connection
        </button>
      </div>
    </div>
  );
}
