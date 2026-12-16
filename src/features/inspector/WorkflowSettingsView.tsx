import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Braces,
  ChevronDown,
  ExternalLink,
  Eye,
  Globe,
  Info,
  Paperclip,
  Plus,
  Server,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowConfig,
  WorkflowHarness,
  WorkflowVariable,
} from '../../types/pipeline';
import { formatBinaryFileSize } from '../../utils/binaryFiles';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../../utils/mcpConfig';
import { getWorkflowHarnessLabel } from '../../utils/frontmatterValidator';
import { slugify } from '../../utils/markdownParser';
import {
  getSkillAttachedFiles,
  resolveSkillLinkedFilesForSkillIds,
} from '../../utils/skillAttachments';
import { sanitizeVariableKey } from '../../utils/workflowVariables';

interface WorkflowSettingsViewProps {
  workflow: WorkflowConfig;
  targetHarness: WorkflowHarness;
  harnessLabel: string;
  defMap: Map<string, MarkdownDefinition>;
  binaryFileMap?: Map<string, BinaryFileAsset>;
  mcpServers: McpServerConfig[];
  onUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  onRemoveGlobal: (defId: string, kind: 'agent' | 'skill') => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onChangeWorkflowHarness: (nextHarness: WorkflowHarness) => void;
  onEditDefinition?: (
    def: MarkdownDefinition,
    options?: { initialMarkdownView?: 'source' | 'preview'; previewOnly?: boolean },
  ) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  focusSection?: 'metadata' | 'global';
  focusNonce?: number;
}

export function WorkflowSettingsView({
  workflow,
  targetHarness,
  harnessLabel,
  defMap,
  binaryFileMap = new Map<string, BinaryFileAsset>(),
  mcpServers,
  onUpdateWorkflow,
  onRemoveGlobal,
  onToggleWorkflowBinaryFile,
  onEditBinaryFile,
  onChangeWorkflowHarness,
  onEditDefinition,
  onToggleWorkflowMcp,
  focusSection,
  focusNonce,
}: WorkflowSettingsViewProps) {
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarDefault, setNewVarDefault] = useState('');
  const [newVarDesc, setNewVarDesc] = useState('');

  const workflowVariables = workflow.variables || [];
  const globalBinaryFileIds = workflow.globalBinaryFileIds || [];
  const globalSkillLinkedFiles = resolveSkillLinkedFilesForSkillIds(
    workflow.globalSkillIds || [],
    Array.from(defMap.values()),
    Array.from(binaryFileMap.values()),
  );
  const totalGlobalFileCount = globalBinaryFileIds.length + globalSkillLinkedFiles.length;
  const activeMcpCount = (workflow.mcpServerIds || []).length;
  const totalGlobalAttachments =
    workflow.globalAgentIds.length +
    workflow.globalSkillIds.length +
    totalGlobalFileCount +
    activeMcpCount;

  const [metadataOpen, setMetadataOpen] = useState(true);
  const [globalOpen, setGlobalOpen] = useState(
    () => totalGlobalAttachments > 0 || focusSection === 'global',
  );
  const [variablesOpen, setVariablesOpen] = useState(() => workflowVariables.length > 0);
  const [notesOpen, setNotesOpen] = useState(() => Boolean(workflow.executionNotes?.trim()));

  const metadataRef = useRef<HTMLDetailsElement>(null);
  const globalRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!focusNonce) return;
    const scrollWithinInspector = (target: HTMLElement | null) => {
      if (!target) return;
      const scrollContainer = target.closest('.overflow-y-auto') as HTMLElement | null;
      if (!scrollContainer) return;
      const targetRect = target.getBoundingClientRect();
      const containerRect = scrollContainer.getBoundingClientRect();
      const nextTop = Math.max(0, targetRect.top - containerRect.top + scrollContainer.scrollTop - 12);
      scrollContainer.scrollTo({ top: nextTop, behavior: 'smooth' });
    };
    if (focusSection === 'global') {
      setGlobalOpen(true);
      requestAnimationFrame(() => scrollWithinInspector(globalRef.current));
    } else if (focusSection === 'metadata') {
      setMetadataOpen(true);
      requestAnimationFrame(() => scrollWithinInspector(metadataRef.current));
    }
  }, [focusSection, focusNonce]);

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

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
      {/* Section 1: Metadata & Harness */}
      <details
        ref={metadataRef}
        open={metadataOpen}
        onToggle={(e) => setMetadataOpen(e.currentTarget.open)}
        data-testid="workflow-metadata-section"
        className="group/sec rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer list-none select-none bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Workflow Metadata</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {harnessLabel}
            </span>
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 transition-transform group-open/sec:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="p-3 space-y-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target AI Harness
              <span
                title={`Only ${harnessLabel}-conforming agents and skills can be assigned from the library. Switching removes incompatible assignments.`}
                aria-label={`Only ${harnessLabel}-conforming agents and skills can be assigned from the library. Switching removes incompatible assignments.`}
                className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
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
          </div>

          <div>
            <label
              htmlFor="workflow-title-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Workflow Name
            </label>
            <input
              id="workflow-title-input"
              type="text"
              value={workflow.title}
              onChange={(e) => {
                const nextTitle = e.target.value;
                const prevAutoSlug = slugify(workflow.title || '');
                const shouldAutoSyncSlug = !workflow.slug.trim() || workflow.slug === prevAutoSlug;
                onUpdateWorkflow(
                  shouldAutoSyncSlug
                    ? { title: nextTitle, slug: slugify(nextTitle) }
                    : { title: nextTitle },
                );
              }}
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
          </div>

          <div>
            <label
              htmlFor="workflow-slug-input"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Workflow ID
              <span
                title={`Used as the workflow identifier and filename (workflows/${slugify(workflow.slug || workflow.title)}.md) in merged exports.`}
                aria-label={`Used as the workflow identifier and filename (workflows/${slugify(workflow.slug || workflow.title)}.md) in merged exports.`}
                className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </label>
            <input
              id="workflow-slug-input"
              type="text"
              value={workflow.slug}
              onChange={(e) => onUpdateWorkflow({ slug: e.target.value })}
              onBlur={() =>
                onUpdateWorkflow({ slug: slugify(workflow.slug || workflow.title) })
              }
              placeholder="e.g. feature-delivery-pipeline"
              className="w-full px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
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
              rows={2}
              value={workflow.description}
              onChange={(e) => onUpdateWorkflow({ description: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
          </div>
        </div>
      </details>

      {/* Section 2: Global Attachments (Agents, Skills, Files, MCP Servers) */}
      <details
        ref={globalRef}
        open={globalOpen}
        onToggle={(e) => setGlobalOpen(e.currentTarget.open)}
        data-testid="workflow-global-attachments-section"
        className="group/sec rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer list-none select-none bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-0">
            <Globe className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Global Attachments</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
              {totalGlobalAttachments} attached
            </span>
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 transition-transform group-open/sec:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="p-3 space-y-4 border-t border-slate-100 dark:border-slate-800">
          {/* Workflow-wide agents */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Workflow-Wide AI Agents
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {workflow.globalAgentIds.length}
              </span>
            </div>
            {workflow.globalAgentIds.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No workflow-wide AI agents assigned. Assign agents from the library.
              </p>
            ) : (
              <div className="space-y-1.5">
                {workflow.globalAgentIds.map((id) => {
                  const definition = defMap.get(id);
                  const agent = definition?.kind === 'agent' ? definition : undefined;
                  if (!agent) {
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                      >
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          Unavailable AI agent ({id})
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveGlobal(id, 'agent')}
                          aria-label={`Remove unavailable global AI agent ${id}`}
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={id} className="relative group/item">
                      <button
                        type="button"
                        data-testid={`inspect-global-agent-${agent.id}`}
                        onClick={() => onEditDefinition?.(agent, { previewOnly: true })}
                        disabled={!onEditDefinition}
                        title={`Preview ${agent.name}`}
                        className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 pr-16 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover/item:text-blue-700 dark:group-hover/item:text-blue-400 transition-colors truncate">
                            {agent.name}
                          </span>
                          {agent.description && (
                            <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                              {agent.description}
                            </span>
                          )}
                          <span className="mt-1 block font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                            agents/{agent.filename}
                          </span>
                        </span>
                        {onEditDefinition && (
                          <Eye
                            className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover/item:text-blue-600 dark:group-hover/item:text-blue-400 shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                      <div className="absolute top-2 right-2 flex items-center gap-0.5">
                        {onEditDefinition && (
                          <button
                            type="button"
                            onClick={() => onEditDefinition(agent)}
                            aria-label={`Edit ${agent.name}`}
                            title={`Edit ${agent.name}`}
                            className="p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveGlobal(agent.id, 'agent')}
                          aria-label={`Remove global AI agent ${agent.name}`}
                          title={`Remove ${agent.name} from global scope`}
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workflow-wide skills */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Workflow-Wide Skills
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {workflow.globalSkillIds.length}
              </span>
            </div>
            {workflow.globalSkillIds.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No workflow-wide skills assigned. Assign skills from the library.
              </p>
            ) : (
              <div className="space-y-1.5">
                {workflow.globalSkillIds.map((id) => {
                  const definition = defMap.get(id);
                  const skill = definition?.kind === 'skill' ? definition : undefined;
                  if (!skill) {
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                      >
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          Unavailable skill ({id})
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveGlobal(id, 'skill')}
                          aria-label={`Remove unavailable global skill ${id}`}
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={id} className="relative group/item">
                      <button
                        type="button"
                        data-testid={`inspect-global-skill-${skill.id}`}
                        onClick={() => onEditDefinition?.(skill, { previewOnly: true })}
                        disabled={!onEditDefinition}
                        title={`Preview ${skill.name}`}
                        className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 pr-16 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover/item:text-blue-700 dark:group-hover/item:text-blue-400 transition-colors truncate">
                            {skill.name}
                          </span>
                          {skill.description && (
                            <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                              {skill.description}
                            </span>
                          )}
                          <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                            skills/{skill.filename}
                            {getSkillAttachedFiles(skill).length > 0 && (
                              <span>
                                {' '}· {getSkillAttachedFiles(skill).length}{' '}
                                {getSkillAttachedFiles(skill).length === 1 ? 'file' : 'files'}
                              </span>
                            )}
                          </span>
                        </span>
                        {onEditDefinition && (
                          <Eye
                            className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover/item:text-blue-600 dark:group-hover/item:text-blue-400 shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                      <div className="absolute top-2 right-2 flex items-center gap-0.5">
                        {onEditDefinition && (
                          <button
                            type="button"
                            onClick={() => onEditDefinition(skill)}
                            aria-label={`Edit ${skill.name}`}
                            title={`Edit ${skill.name}`}
                            className="p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveGlobal(skill.id, 'skill')}
                          aria-label={`Remove global skill ${skill.name}`}
                          title={`Remove ${skill.name} from global scope`}
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workflow-wide attached files */}
          <div
            data-testid="workflow-attached-files-section"
            className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                Workflow-Wide Attached Files
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {totalGlobalFileCount}
              </span>
            </div>
            {totalGlobalFileCount === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No workflow-wide files attached. Assign files or skills with attachments from the library.
              </p>
            ) : (
              <div className="space-y-1.5">
                {globalBinaryFileIds.map((id) => {
                  const asset = binaryFileMap.get(id);
                  if (!asset) {
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                      >
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          Unavailable file ({id})
                        </span>
                        {onToggleWorkflowBinaryFile && (
                          <button
                            type="button"
                            onClick={() => onToggleWorkflowBinaryFile(id)}
                            aria-label={`Remove unavailable workflow file ${id}`}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div key={id} className="relative group/item">
                      <button
                        type="button"
                        data-testid={`inspect-global-file-${asset.id}`}
                        onClick={() => onEditBinaryFile?.(asset)}
                        disabled={!onEditBinaryFile}
                        title={`Inspect ${asset.name}`}
                        className={`w-full text-left flex items-start justify-between gap-2.5 p-2.5 ${
                          onToggleWorkflowBinaryFile ? 'pr-10' : ''
                        } rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:hover:border-slate-200 dark:disabled:hover:border-slate-800 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover/item:text-blue-700 dark:group-hover/item:text-blue-400 transition-colors truncate">
                            {asset.name}
                          </span>
                          {asset.description && (
                            <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                              {asset.description}
                            </span>
                          )}
                          <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                            files/{asset.filename} · {formatBinaryFileSize(asset.sizeBytes)}
                          </span>
                        </span>
                        {onEditBinaryFile && (
                          <Eye
                            className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover/item:text-blue-600 dark:group-hover/item:text-blue-400 shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                      {onToggleWorkflowBinaryFile && (
                        <button
                          type="button"
                          onClick={() => onToggleWorkflowBinaryFile(asset.id)}
                          aria-label={`Remove attached file ${asset.name} from workflow`}
                          title={`Remove ${asset.name} from global scope`}
                          className="absolute top-2 right-2 p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {globalSkillLinkedFiles.map((link) => {
                  const key = `global-skill-file-${link.skill.id}-${link.binaryFileId}`;
                  if (link.missing || !link.file) {
                    return (
                      <div
                        key={key}
                        data-testid={`inspect-global-skill-file-${link.skill.id}-${link.binaryFileId}`}
                        className="p-2.5 rounded-md border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20"
                      >
                        <div className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Unavailable file ({link.binaryFileId})</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-amber-700/80 dark:text-amber-400/80 truncate">
                          via {link.skill.name} · {link.relativePath}
                        </div>
                      </div>
                    );
                  }
                  const asset = link.file;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`inspect-global-skill-file-${link.skill.id}-${asset.id}`}
                      onClick={() => onEditBinaryFile?.(asset)}
                      disabled={!onEditBinaryFile}
                      title={`Inspect ${asset.name} (linked via skill ${link.skill.name})`}
                      className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:hover:border-slate-200 dark:disabled:hover:border-slate-800 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                          {asset.name}
                        </span>
                        {asset.description && (
                          <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                            {asset.description}
                          </span>
                        )}
                        <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          via {link.skill.name} · {link.relativePath} · {formatBinaryFileSize(asset.sizeBytes)}
                        </span>
                      </span>
                      {onEditBinaryFile && (
                        <Eye
                          className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workflow MCP Servers */}
          <div
            data-testid="workflow-mcp-section"
            className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Workflow MCP Servers
                <span
                  title="Assigned servers are exported as local opencode.json and .vscode/mcp.json configs."
                  aria-label="Assigned servers are exported as local opencode.json and .vscode/mcp.json configs."
                  className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
                >
                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </h4>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {activeMcpCount}
              </span>
            </div>
            {mcpServers.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No MCP servers configured yet.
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
                      </div>

                      {!compat.supported && (
                        <div className="pl-6 flex items-center justify-between gap-2 text-[10.5px] text-amber-800 dark:text-amber-300">
                          <span>
                            {checked
                              ? `Missing ${harnessLabel} config — skipped on export`
                              : `No ${harnessLabel} JSON config`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </details>

      {/* Section 3: Workflow Variables */}
      <details
        open={variablesOpen}
        onToggle={(e) => setVariablesOpen(e.currentTarget.open)}
        data-testid="workflow-variables-section"
        className="group/sec rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer list-none select-none bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-0">
            <Braces className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Workflow Variables</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
              {workflowVariables.length} defined
            </span>
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 transition-transform group-open/sec:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="p-3 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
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
      </details>

      {/* Section 4: Global Execution Instructions */}
      <details
        open={notesOpen}
        onToggle={(e) => setNotesOpen(e.currentTarget.open)}
        data-testid="workflow-execution-notes-section"
        className="group/sec rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer list-none select-none bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
          <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            Global Execution Instructions
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
              {workflow.executionNotes?.trim() ? 'Set' : 'Optional'}
            </span>
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 transition-transform group-open/sec:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="p-3 space-y-2 border-t border-slate-100 dark:border-slate-800">
          <label htmlFor="workflow-notes-input" className="sr-only">
            Global Execution Instructions
          </label>
          <textarea
            id="workflow-notes-input"
            rows={4}
            value={workflow.executionNotes}
            onChange={(e) => onUpdateWorkflow({ executionNotes: e.target.value })}
            placeholder="Extra rules for AI agents implementing this workflow..."
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
          />
          {workflowVariables.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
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
      </details>
    </div>
  );
}
