import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CanvasStation,
  MarkdownDefinition,
  PipelineEdge,
  WorkflowConfig,
  WorkflowHarness,
} from '../types/pipeline';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import { downloadSingleMarkdown, formatBytes } from '../utils/zipExporter';
import { getTagColors } from '../utils/tagColors';

interface InspectorPanelProps {
  workflow: WorkflowConfig;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  definitions: MarkdownDefinition[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  generatedMarkdown: string;
  onUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  onChangeWorkflowHarness: (nextHarness: WorkflowHarness) => void;
  onUpdateStation: (stationId: string, patch: Partial<CanvasStation>) => void;
  onDuplicateStation?: (stationId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onConnectStations: (sourceId: string, targetId: string) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  onDeleteEdge: (edgeId: string) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onCloseDrawer?: () => void;
}

type PanelTab = 'inspector' | 'markdown';

export function InspectorPanel({
  workflow,
  stations,
  edges,
  definitions,
  selectedStationId,
  selectedEdgeId,
  generatedMarkdown,
  onUpdateWorkflow,
  onChangeWorkflowHarness,
  onUpdateStation,
  onDuplicateStation,
  onDeleteStation,
  onConnectStations,
  onUpdateEdge,
  onDeleteEdge,
  onEditDefinition,
  onCloseDrawer,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<PanelTab>('inspector');
  const [copied, setCopied] = useState(false);
  const [connectTargetId, setConnectTargetId] = useState('');

  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const stationMap = new Map(stations.map((s) => [s.id, s]));
  const selectedStation = selectedStationId ? stationMap.get(selectedStationId) : undefined;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) : undefined;

  const targetHarness: WorkflowHarness = workflow.targetHarness || 'opencode';
  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const allAgents = definitions.filter(
    (d) => d.kind === 'agent' && isDefinitionCompatibleWithHarness(d, targetHarness),
  );
  const allSkills = definitions.filter(
    (d) => d.kind === 'skill' && isDefinitionCompatibleWithHarness(d, targetHarness),
  );
  const allWorkflows = definitions.filter((d) => d.kind === 'workflow');

  const mdBytes = new TextEncoder().encode(generatedMarkdown).length;
  const mdLines = generatedMarkdown.split('\n').length;

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generatedMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const toggleStationAssignment = (
    station: CanvasStation,
    defId: string,
    kind: 'agent' | 'skill',
  ) => {
    const key = kind === 'agent' ? 'agentIds' : 'skillIds';
    const current = station[key];
    const next = current.includes(defId)
      ? current.filter((id) => id !== defId)
      : [...current, defId];
    onUpdateStation(station.id, { [key]: next });
  };

  const toggleGlobalAssignment = (defId: string, kind: 'agent' | 'skill') => {
    const key = kind === 'agent' ? 'globalAgentIds' : 'globalSkillIds';
    const current = workflow[key];
    const next = current.includes(defId)
      ? current.filter((id) => id !== defId)
      : [...current, defId];
    onUpdateWorkflow({ [key]: next });
  };

  return (
    <aside
      aria-label="Pipeline Inspector and Generated Markdown"
      className="w-full xl:w-[352px] shrink-0 xl:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full"
    >
      {/* Tab Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Inspector mode"
          className="grid grid-cols-2 gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md flex-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'inspector'}
            onClick={() => setTab('inspector')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'inspector'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {selectedStation
              ? 'Station Inspector'
              : selectedEdge
                ? 'Edge Inspector'
                : 'Workflow Settings'}
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'markdown'}
            onClick={() => setTab('markdown')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'markdown'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            WORKFLOW.md
          </button>
        </div>
        {onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close inspector drawer"
            className="xl:hidden inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'markdown' ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2">
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {mdLines} lines · {formatBytes(mdBytes)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadSingleMarkdown('WORKFLOW.md', generatedMarkdown)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                .md
              </button>
            </div>
          </div>

          <pre
            data-testid="live-workflow-markdown"
            className="flex-1 overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950/60 whitespace-pre-wrap break-words select-text"
          >
            {generatedMarkdown}
          </pre>
        </div>
      ) : selectedStation ? (
        /* Station Inspector */
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Station Configuration
              </h3>
              {defMap.get(selectedStation.definitionId) && (
                <button
                  type="button"
                  onClick={() =>
                    onEditDefinition(defMap.get(selectedStation.definitionId)!)
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap"
                >
                  Edit Source .md
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
            {(defMap.get(selectedStation.definitionId)?.tags || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(defMap.get(selectedStation.definitionId)?.tags || []).map((tag) => {
                  const palette = getTagColors(tag);
                  return (
                    <span
                      key={tag}
                      className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10.5px] font-medium ${palette.chip}`}
                    >
                      #{tag}
                    </span>
                  );
                })}
              </div>
            )}

            <div>
              <label
                htmlFor="station-label-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Station Label
              </label>
              <input
                id="station-label-input"
                type="text"
                value={selectedStation.label}
                onChange={(e) =>
                  onUpdateStation(selectedStation.id, { label: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>

            <div>
              <label
                htmlFor="station-notes-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Station Run Instructions (optional)
              </label>
              <textarea
                id="station-notes-input"
                rows={3}
                value={selectedStation.notes || ''}
                onChange={(e) =>
                  onUpdateStation(selectedStation.id, { notes: e.target.value })
                }
                placeholder="Override instructions or expected output artifacts for this station..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>
          </div>

          {/* Station Agents */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Assigned AI Agents
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {harnessLabel} · {selectedStation.agentIds.length} selected
              </span>
            </div>
            {allAgents.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No {harnessLabel}-compatible AI agents in library yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {allAgents.map((agent) => {
                  const checked = selectedStation.agentIds.includes(agent.id);
                  return (
                    <label
                      key={agent.id}
                      className="flex items-start gap-2.5 p-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          toggleStationAssignment(selectedStation, agent.id, 'agent')
                        }
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                          {agent.name}
                        </span>
                        <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          agents/{agent.filename}
                        </span>
                        {agent.tags && agent.tags.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {agent.tags.map((t) => (
                              <span
                                key={t}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-medium ${getTagColors(t).chip}`}
                              >
                                #{t}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Station Skills */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Assigned Skills
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {harnessLabel} · {selectedStation.skillIds.length} selected
              </span>
            </div>
            {allSkills.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No {harnessLabel}-compatible skills in library yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {allSkills.map((skill) => {
                  const checked = selectedStation.skillIds.includes(skill.id);
                  return (
                    <label
                      key={skill.id}
                      className="flex items-start gap-2.5 p-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          toggleStationAssignment(selectedStation, skill.id, 'skill')
                        }
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                          {skill.name}
                        </span>
                        <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          skills/{skill.filename}
                        </span>
                        {skill.tags && skill.tags.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {skill.tags.map((t) => (
                              <span
                                key={t}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-medium ${getTagColors(t).chip}`}
                              >
                                #{t}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Outgoing Connections */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Outgoing Connections
            </h4>
            {edges
              .filter((e) => e.sourceId === selectedStation.id)
              .map((edge) => {
                const target = stationMap.get(edge.targetId);
                return (
                  <div
                    key={edge.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {target?.label || edge.targetId}
                      </span>
                      {edge.label && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          ({edge.label})
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteEdge(edge.id)}
                      aria-label={`Delete connection to ${target?.label || edge.targetId}`}
                      className="text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

            {stations.length > 1 && (
              <div className="flex items-center gap-2 pt-1">
                <select
                  aria-label="Connect to downstream station"
                  value={connectTargetId}
                  onChange={(e) => setConnectTargetId(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
                >
                  <option value="">Connect to station...</option>
                  {stations
                    .filter(
                      (s) =>
                        s.id !== selectedStation.id &&
                        !edges.some(
                          (e) => e.sourceId === selectedStation.id && e.targetId === s.id,
                        ),
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!connectTargetId}
                  onClick={() => {
                    if (connectTargetId) {
                      onConnectStations(selectedStation.id, connectTargetId);
                      setConnectTargetId('');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 rounded-md transition-colors whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Connect
                </button>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            {onDuplicateStation && (
              <button
                type="button"
                onClick={() => onDuplicateStation(selectedStation.id)}
                className="w-full py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Duplicate Station
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteStation(selectedStation.id)}
              className="w-full py-2 px-3 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 rounded-md transition-colors flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Remove Station from Canvas
            </button>
          </div>
        </div>
      ) : selectedEdge ? (
        /* Edge Inspector */
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="space-y-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Connection Transition
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
              <strong className="text-slate-900 dark:text-slate-100">
                {stationMap.get(selectedEdge.sourceId)?.label || selectedEdge.sourceId}
              </strong>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <strong className="text-slate-900 dark:text-slate-100">
                {stationMap.get(selectedEdge.targetId)?.label || selectedEdge.targetId}
              </strong>
            </p>
          </div>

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
              value={selectedEdge.label || ''}
              onChange={(e) =>
                onUpdateEdge(selectedEdge.id, { label: e.target.value })
              }
              placeholder="e.g. spec.md approved, tests passing"
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Rendered on the pipeline graph and included in WORKFLOW.md handoff rules.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onDeleteEdge(selectedEdge.id)}
              className="w-full py-2 px-3 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 rounded-md transition-colors flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Delete Connection
            </button>
          </div>
        </div>
      ) : (
        /* Workflow Settings Inspector */
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Workflow Metadata
            </h3>
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target AI Harness
              </span>
              <div
                role="radiogroup"
                aria-label="Workflow target harness"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
              >
                {(['opencode', 'github-claude'] as const).map((harness) => {
                  const active = targetHarness === harness;
                  return (
                    <button
                      key={harness}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeWorkflowHarness(harness)}
                      className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {getWorkflowHarnessLabel(harness)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Only {harnessLabel}-conforming agents and skills are shown and assignable. Switching removes incompatible assignments.
              </p>
            </div>
            <div>
              <label
                htmlFor="workflow-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Pipeline Name
              </label>
              <input
                id="workflow-title-input"
                type="text"
                value={workflow.title}
                onChange={(e) => onUpdateWorkflow({ title: e.target.value })}
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>

            <div>
              <label
                htmlFor="workflow-desc-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Overview Description
              </label>
              <textarea
                id="workflow-desc-input"
                rows={3}
                value={workflow.description}
                onChange={(e) => onUpdateWorkflow({ description: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>

            <div>
              <label
                htmlFor="workflow-notes-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Global Execution Instructions
              </label>
              <textarea
                id="workflow-notes-input"
                rows={3}
                value={workflow.executionNotes}
                onChange={(e) => onUpdateWorkflow({ executionNotes: e.target.value })}
                placeholder="Extra rules for AI agents implementing this workflow..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>

            {allWorkflows.length > 0 && (
              <div>
                <label
                  htmlFor="workflow-policy-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Base Workflow Policy (.md)
                </label>
                <select
                  id="workflow-policy-select"
                  value={workflow.workflowTemplateId || ''}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      workflowTemplateId: e.target.value || null,
                    })
                  }
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
                >
                  <option value="">None attached</option>
                  {allWorkflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name} ({wf.filename})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={workflow.inlineDefinitions}
                onChange={(e) =>
                  onUpdateWorkflow({ inlineDefinitions: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                Inline full station, agent, and skill markdown inside{' '}
                <code className="font-mono text-[11px]">WORKFLOW.md</code>
              </span>
            </label>
          </div>

          {/* Workflow-wide agents */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Workflow-Wide AI Agents
              </h4>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                {harnessLabel}
              </span>
            </div>
            {allAgents.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No {harnessLabel}-compatible AI agents available.
              </p>
            ) : (
              <div className="space-y-1.5">
                {allAgents.map((agent) => (
                  <label
                    key={agent.id}
                    className="flex items-center gap-2.5 p-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={workflow.globalAgentIds.includes(agent.id)}
                      onChange={() => toggleGlobalAssignment(agent.id, 'agent')}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {agent.name}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Workflow-wide skills */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Workflow-Wide Skills
              </h4>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                {harnessLabel}
              </span>
            </div>
            {allSkills.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No {harnessLabel}-compatible skills available.
              </p>
            ) : (
              <div className="space-y-1.5">
                {allSkills.map((skill) => (
                  <label
                    key={skill.id}
                    className="flex items-center gap-2.5 p-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={workflow.globalSkillIds.includes(skill.id)}
                      onChange={() => toggleGlobalAssignment(skill.id, 'skill')}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {skill.name}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
