import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  PanelRightClose,
  Pencil,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CanvasStation,
  EdgeConditionType,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  WorkflowConfig,
  WorkflowHarness,
  WorkflowVariable,
} from '../types/pipeline';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../utils/mcpConfig';
import type { StationArtifactContract } from '../utils/artifactContracts';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import { formatEdgeSummary } from '../utils/workflowGenerator';
import { sanitizeVariableKey } from '../utils/workflowVariables';
import { downloadSingleMarkdown, formatBytes } from '../utils/zipExporter';
import { getTagColors } from '../utils/tagColors';

interface InspectorPanelProps {
  workflow: WorkflowConfig;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  generatedMarkdown: string;
  resolveVariables: boolean;
  onToggleResolveVariables: (resolve: boolean) => void;
  artifactContracts: Record<string, StationArtifactContract>;
  onUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  onChangeWorkflowHarness: (nextHarness: WorkflowHarness) => void;
  onUpdateStation: (stationId: string, patch: Partial<CanvasStation>) => void;
  onDuplicateStation?: (stationId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onConnectStations: (sourceId: string, targetId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  onDeleteEdge: (edgeId: string) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onCollapseSidebar?: () => void;
  onCloseDrawer?: () => void;
}

type PanelTab = 'inspector' | 'markdown';

export function InspectorPanel({
  workflow,
  stations,
  edges,
  definitions,
  mcpServers = [],
  selectedStationId,
  selectedEdgeId,
  generatedMarkdown,
  resolveVariables,
  onToggleResolveVariables,
  artifactContracts,
  onUpdateWorkflow,
  onChangeWorkflowHarness,
  onUpdateStation,
  onDuplicateStation,
  onDeleteStation,
  onConnectStations,
  onSelectEdge,
  onUpdateEdge,
  onDeleteEdge,
  onEditDefinition,
  onToggleWorkflowMcp,
  onCreateMcpServer,
  onEditMcpServer,
  onCollapseSidebar,
  onCloseDrawer,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<PanelTab>('inspector');
  const [copied, setCopied] = useState(false);
  const [connectTargetId, setConnectTargetId] = useState('');
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarDefault, setNewVarDefault] = useState('');
  const [newVarDesc, setNewVarDesc] = useState('');

  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const stationMap = new Map(stations.map((s) => [s.id, s]));
  const selectedStation = selectedStationId ? stationMap.get(selectedStationId) : undefined;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) : undefined;
  const selectedStationContract = selectedStation
    ? artifactContracts[selectedStation.id]
    : undefined;
  const workflowVariables = workflow.variables || [];

  const targetHarness: WorkflowHarness = workflow.targetHarness || 'opencode';
  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const allAgents = definitions.filter(
    (d) => d.kind === 'agent' && isDefinitionCompatibleWithHarness(d, targetHarness),
  );
  const allSkills = definitions.filter(
    (d) => d.kind === 'skill' && isDefinitionCompatibleWithHarness(d, targetHarness),
  );
  const allWorkflows = definitions.filter((d) => d.kind === 'workflow');

  const handleAddVariable = () => {
    const cleanKey = sanitizeVariableKey(newVarKey);
    if (!cleanKey) return;
    if (workflowVariables.some((v) => v.key === cleanKey)) return;
    const next: WorkflowVariable = {
      id: `var-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      key: cleanKey,
      defaultValue: newVarDefault.trim(),
      description: newVarDesc.trim() || undefined,
    };
    onUpdateWorkflow({ variables: [...workflowVariables, next] });
    setNewVarKey('');
    setNewVarDefault('');
    setNewVarDesc('');
  };

  const handleUpdateVariable = (varId: string, patch: Partial<WorkflowVariable>) => {
    onUpdateWorkflow({
      variables: workflowVariables.map((v) => (v.id === varId ? { ...v, ...patch } : v)),
    });
  };

  const handleRemoveVariable = (varId: string) => {
    onUpdateWorkflow({
      variables: workflowVariables.filter((v) => v.id !== varId),
    });
  };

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
        {onCollapseSidebar && (
          <button
            type="button"
            data-testid="collapse-right-sidebar"
            onClick={onCollapseSidebar}
            aria-label="Collapse inspector sidebar"
            title="Collapse inspector sidebar (])"
            className="hidden xl:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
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
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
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
            {workflowVariables.length > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Variables preview
                </span>
                <div
                  role="radiogroup"
                  aria-label="Variable preview mode"
                  className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!resolveVariables}
                    onClick={() => onToggleResolveVariables(false)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      !resolveVariables
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Template
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={resolveVariables}
                    onClick={() => onToggleResolveVariables(true)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                      resolveVariables
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Resolved
                  </button>
                </div>
              </div>
            )}
          </div>

          <pre
            data-testid="live-workflow-markdown"
            className="flex-1 min-h-0 overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950/60 whitespace-pre-wrap break-words select-text"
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
              {workflowVariables.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[10.5px] text-slate-400 dark:text-slate-500 mr-0.5">
                    Insert variable:
                  </span>
                  {workflowVariables.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        const curr = selectedStation.notes || '';
                        const sep = curr && !curr.endsWith(' ') ? ' ' : '';
                        onUpdateStation(selectedStation.id, {
                          notes: `${curr}${sep}{{${v.key}}}`,
                        });
                      }}
                      className="px-1.5 py-0.5 font-mono text-[10.5px] bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 rounded transition-colors"
                    >
                      {`{{${v.key}}}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Artifact Contracts */}
          {selectedStationContract && (
            <div
              data-testid="station-artifact-contracts"
              className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Artifact Contracts
                </h4>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {selectedStationContract.declaredInputs.length} in ·{' '}
                  {selectedStationContract.declaredOutputs.length} out
                </span>
              </div>

              {selectedStationContract.declaredInputs.length === 0 &&
              selectedStationContract.declaredOutputs.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  No inputs or outputs declared in frontmatter. Click{' '}
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Edit Source .md
                  </span>{' '}
                  to declare artifact contracts.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {selectedStationContract.declaredInputs.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Required Inputs{' '}
                        {selectedStationContract.isEntryStation && (
                          <span className="font-normal text-slate-400 dark:text-slate-500">
                            (pipeline entry)
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1">
                        {selectedStationContract.declaredInputs.map((input) => {
                          const isMissing =
                            selectedStationContract.missingInputs.includes(input);
                          return (
                            <li
                              key={input}
                              className="flex items-center justify-between gap-2 py-1 px-2 rounded border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {isMissing ? (
                                  <AlertTriangle
                                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
                                  {input}
                                </span>
                              </span>
                              <span
                                className={`text-[10.5px] font-medium whitespace-nowrap ${
                                  isMissing
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {isMissing ? 'Missing upstream' : 'Satisfied'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {selectedStationContract.declaredOutputs.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Declared Outputs
                      </div>
                      <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-2 gap-y-1">
                        {selectedStationContract.declaredOutputs.map((out, i) => (
                          <span key={out} className="inline-flex items-center gap-1.5">
                            {i > 0 && (
                              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span>{out}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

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
                const summary = formatEdgeSummary(edge);
                return (
                  <div
                    key={edge.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectEdge(edge.id)}
                      className="inline-flex items-center gap-1.5 min-w-0 text-left hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {target?.label || edge.targetId}
                      </span>
                      {summary && (
                        <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          ({summary})
                        </span>
                      )}
                    </button>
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
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Transition Type
            </span>
            <div
              role="radiogroup"
              aria-label="Edge transition condition"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
            >
              {(
                [
                  { id: 'default', label: 'Standard' },
                  { id: 'on-pass', label: 'On Pass' },
                  { id: 'on-fail', label: 'On Fail' },
                  { id: 'retry', label: 'Retry Loop' },
                ] as { id: EdgeConditionType; label: string }[]
              ).map((opt) => {
                const active = (selectedEdge.conditionType || 'default') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      onUpdateEdge(selectedEdge.id, {
                        conditionType: opt.id,
                        maxRetries:
                          opt.id === 'retry'
                            ? selectedEdge.maxRetries || 2
                            : selectedEdge.maxRetries,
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
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Retry Loops allow bounded feedback back to an earlier station without causing a cycle error.
            </p>
          </div>

          {selectedEdge.conditionType === 'retry' && (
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
                  value={selectedEdge.maxRetries ?? 2}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    onUpdateEdge(selectedEdge.id, {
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

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(selectedEdge.requiresApproval)}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, { requiresApproval: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  Human Approval Gate
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Require explicit human sign-off before advancing to the next station.
                </span>
              </span>
            </label>

            {selectedEdge.requiresApproval && (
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
                  value={selectedEdge.approvalPrompt || ''}
                  onChange={(e) =>
                    onUpdateEdge(selectedEdge.id, { approvalPrompt: e.target.value })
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
              {workflowVariables.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[10.5px] text-slate-400 dark:text-slate-500 mr-0.5">
                    Insert variable:
                  </span>
                  {workflowVariables.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        const curr = workflow.executionNotes || '';
                        const sep = curr && !curr.endsWith(' ') ? ' ' : '';
                        onUpdateWorkflow({ executionNotes: `${curr}${sep}{{${v.key}}}` });
                      }}
                      className="px-1.5 py-0.5 font-mono text-[10.5px] bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 rounded transition-colors"
                    >
                      {`{{${v.key}}}`}
                    </button>
                  ))}
                </div>
              )}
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

          {/* Workflow Variables */}
          <div
            data-testid="workflow-variables-section"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Braces className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Workflow Variables
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {workflowVariables.length} defined
              </span>
            </div>

            {workflowVariables.length > 0 && (
              <div className="space-y-2">
                {workflowVariables.map((v) => (
                  <div
                    key={v.id}
                    className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        {`{{${v.key}}}`}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleRemoveVariable(v.id)}
                        aria-label={`Remove variable ${v.key}`}
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <input
                      type="text"
                      aria-label={`Default value for ${v.key}`}
                      value={v.defaultValue}
                      onChange={(e) =>
                        handleUpdateVariable(v.id, { defaultValue: e.target.value })
                      }
                      placeholder="Default value"
                      className="w-full px-2 py-1 font-mono text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                    />
                    <input
                      type="text"
                      aria-label={`Description for ${v.key}`}
                      value={v.description || ''}
                      onChange={(e) =>
                        handleUpdateVariable(v.id, { description: e.target.value })
                      }
                      placeholder="Short description (optional)"
                      className="w-full px-2 py-1 text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="p-2.5 rounded-md border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  aria-label="New variable name"
                  value={newVarKey}
                  onChange={(e) => setNewVarKey(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddVariable();
                    }
                  }}
                  placeholder="variable_name"
                  className="px-2 py-1.5 font-mono text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  aria-label="New variable default value"
                  value={newVarDefault}
                  onChange={(e) => setNewVarDefault(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddVariable();
                    }
                  }}
                  placeholder="default value"
                  className="px-2 py-1.5 font-mono text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="New variable description"
                  value={newVarDesc}
                  onChange={(e) => setNewVarDesc(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddVariable();
                    }
                  }}
                  placeholder="Description (optional)"
                  className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  disabled={!sanitizeVariableKey(newVarKey)}
                  onClick={handleAddVariable}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 rounded transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>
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

          {/* Workflow MCP Servers */}
          <div
            data-testid="workflow-mcp-section"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Workflow MCP Servers
              </h4>
              {onCreateMcpServer && (
                <button
                  type="button"
                  data-testid="inspector-add-mcp-button"
                  onClick={onCreateMcpServer}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add Server
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Assigned servers are exported as local{' '}
              <code className="font-mono">opencode.json</code> and{' '}
              <code className="font-mono">.vscode/mcp.json</code> configs.
            </p>
            {mcpServers.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No MCP servers configured yet. Click + Add Server to configure one.
              </p>
            ) : (
              <div className="space-y-1.5">
                {mcpServers.map((server) => {
                  const checked = (workflow.mcpServerIds || []).includes(server.id);
                  const evalRes = evaluateMcpServer(server);
                  const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
                  const unsupportedChecked = checked && !compat.supported;
                  const unsupportedUnchecked = !checked && !compat.supported;
                  const targets = [
                    evalRes.supportsOpenCode ? 'OC' : null,
                    evalRes.supportsGithub ? 'GH' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <div
                      key={server.id}
                      className={`p-2 rounded-md border space-y-1.5 ${
                        unsupportedChecked
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label
                          className={`flex items-start gap-2.5 min-w-0 flex-1 ${
                            unsupportedUnchecked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={unsupportedUnchecked}
                            onChange={() => {
                              if (onToggleWorkflowMcp) {
                                onToggleWorkflowMcp(server.id);
                              } else {
                                const current = workflow.mcpServerIds || [];
                                const next = current.includes(server.id)
                                  ? current.filter((id) => id !== server.id)
                                  : [...current, server.id];
                                onUpdateWorkflow({ mcpServerIds: next });
                              }
                            }}
                            className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600 disabled:opacity-50"
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                {server.name}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                                {targets || 'none'}
                              </span>
                              {(unsupportedChecked || compat.hasSchemaWarnings) && (
                                <AlertTriangle
                                  className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <span
                              title={summarizeMcpServerTarget(server)}
                              className="block font-mono text-[10.5px] text-slate-500 dark:text-slate-400 truncate"
                            >
                              {server.key} · {summarizeMcpServerTarget(server)}
                            </span>
                          </span>
                        </label>
                        {onEditMcpServer && (
                          <button
                            type="button"
                            onClick={() => onEditMcpServer(server)}
                            aria-label={`Edit MCP server ${server.name}`}
                            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded shrink-0"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {!compat.supported && (
                        <div className="pl-6 flex items-center justify-between gap-2 text-[10.5px] text-amber-800 dark:text-amber-300">
                          <span>
                            {checked
                              ? `Missing ${harnessLabel} config — skipped on export`
                              : `No ${harnessLabel} JSON config`}
                          </span>
                          {onEditMcpServer && (
                            <button
                              type="button"
                              onClick={() => onEditMcpServer(server)}
                              className="font-medium text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                            >
                              Configure
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
