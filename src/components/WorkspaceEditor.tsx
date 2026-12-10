import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  HardDrive,
  Layers,
  Search,
  Server,
  Wrench,
  Plus,
  Paperclip,
  X,
} from 'lucide-react';
import type {
  CollectionHarnessPreference,
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
import { HARNESS_PRESETS } from '../utils/harnessPresets';
import { slugify } from '../utils/markdownParser';
import {
  computeBulkSelectUpdate,
  filterAndSortWorkflows,
  type WorkflowHarnessFilter,
  type WorkflowScopeFilter,
  type WorkflowSortOption,
} from '../utils/workflowCollectionFilters';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';

export interface WorkflowCollectionInput {
  id?: string;
  name: string;
  description: string;
  workflowIds: string[];
  extraMcpServerIds: string[];
  extraSkillIds: string[];
  extraAgentIds?: string[];
  fileIds?: string[];
  preferredHarness: CollectionHarnessPreference;
}

export type WorkspaceTab = 'workflows' | 'agents' | 'mcp' | 'files' | 'skills' | 'settings';

interface WorkspaceEditorProps {
  initialCollection: WorkflowCollection | null;
  duplicateFrom?: WorkflowCollection | null;
  initialWorkflowIds?: string[];
  workflows: SavedWorkflowRecord[];
  availableSkills: MarkdownDefinition[];
  availableAgents?: MarkdownDefinition[];
  availableMcpServers: McpServerConfig[];
  availableFiles?: BinaryFileAsset[];
  initialTab?: WorkspaceTab;
  onCreateWorkflow?: () => void;
  onCreateMcpServer?: () => void;
  onUploadFile?: () => void;
  onOpenWorkflow?: (workflowId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  isWorkflowPublished?: (workflowId: string) => boolean;
  isWorkflowOwnedByUser?: (workflowId: string) => boolean;
  onSave: (input: WorkflowCollectionInput) => Promise<string | null>;
  onSaved: (workspaceId: string) => void;
  onClose: () => void;
}

function buildDuplicateName(sourceName: string): string {
  const cleaned = sourceName.trim().replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
  return `${cleaned || 'Workspace'} (Copy)`;
}

function filterWorkspaceDefinitions(definitions: MarkdownDefinition[], query: string): MarkdownDefinition[] {
  const normalized = query.trim().toLowerCase();
  return definitions.filter((definition) =>
    `${definition.name} ${definition.id} ${definition.filename} ${definition.description}`.toLowerCase().includes(normalized),
  );
}

export function WorkspaceEditor({
  initialCollection,
  duplicateFrom = null,
  initialWorkflowIds,
  workflows,
  availableSkills,
  availableAgents = [],
  availableMcpServers,
  availableFiles = [],
  initialTab = 'workflows',
  onCreateWorkflow,
  onCreateMcpServer,
  onUploadFile,
  onOpenWorkflow,
  onDirtyChange,
  isWorkflowPublished,
  isWorkflowOwnedByUser,
  onSave,
  onSaved,
  onClose,
}: WorkspaceEditorProps) {
  const isEditing = Boolean(initialCollection);
  const isDuplicating = !isEditing && Boolean(duplicateFrom);
  const seed = initialCollection ?? duplicateFrom;
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>(seed?.fileIds || []);
  const [fileQuery, setFileQuery] = useState('');

  const [name, setName] = useState(() => {
    if (initialCollection) return initialCollection.name;
    if (duplicateFrom) return buildDuplicateName(duplicateFrom.name);
    return '';
  });
  const [description, setDescription] = useState(seed?.description ?? '');
  const [preferredHarness, setPreferredHarness] = useState<CollectionHarnessPreference>(
    seed?.preferredHarness ?? 'auto',
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const validSet = new Set(workflows.map((w) => w.id));
    if (seed) {
      return [...seed.workflowIds];
    }
    if (initialWorkflowIds && initialWorkflowIds.length > 0) {
      return initialWorkflowIds.filter((id) => validSet.has(id));
    }
    return [];
  });

  // Scalable workflow picker controls
  const [workflowQuery, setWorkflowQuery] = useState('');
  const [workflowScope, setWorkflowScope] = useState<WorkflowScopeFilter>('all');
  const [workflowHarness, setWorkflowHarness] = useState<WorkflowHarnessFilter>('all');
  const [workflowSort, setWorkflowSort] = useState<WorkflowSortOption>('selected-first');

  const [extraMcpIds, setExtraMcpIds] = useState<string[]>(() => {
    return [...(seed?.extraMcpServerIds || [])];
  });
  const [extraSkillIds, setExtraSkillIds] = useState<string[]>(() => {
    return [...(seed?.extraSkillIds || [])];
  });
  const [extraAgentIds, setExtraAgentIds] = useState<string[]>(seed?.extraAgentIds || []);
  const [agentQuery, setAgentQuery] = useState('');

  const [mcpExpanded, setMcpExpanded] = useState(true);
  const [skillsExpanded, setSkillsExpanded] = useState(true);
  const [mcpQuery, setMcpQuery] = useState('');
  const [skillQuery, setSkillQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [step, setStep] = useState(0);
  const draft = JSON.stringify({
    name, description, preferredHarness, selectedIds, extraMcpIds, extraSkillIds, extraAgentIds, selectedFileIds,
  });
  const [savedDraft, setSavedDraft] = useState(draft);
  const appliedSeed = useRef(initialCollection?.updatedAt);
  const dirty = draft !== savedDraft;
  const showDetails = isEditing ? activeTab === 'settings' : step === 0;
  const showResources = isEditing || step === 1;

  useEffect(() => {
    if (!initialCollection || dirty || appliedSeed.current === initialCollection.updatedAt) return;
    appliedSeed.current = initialCollection.updatedAt;
    const next = {
      name: initialCollection.name,
      description: initialCollection.description,
      preferredHarness: initialCollection.preferredHarness,
      selectedIds: initialCollection.workflowIds,
      extraMcpIds: initialCollection.extraMcpServerIds || [],
      extraSkillIds: initialCollection.extraSkillIds || [],
      extraAgentIds: initialCollection.extraAgentIds || [],
      selectedFileIds: initialCollection.fileIds || [],
    };
    setName(next.name);
    setDescription(next.description);
    setPreferredHarness(next.preferredHarness);
    setSelectedIds(next.selectedIds);
    setExtraMcpIds(next.extraMcpIds);
    setExtraSkillIds(next.extraSkillIds);
    setExtraAgentIds(next.extraAgentIds);
    setSelectedFileIds(next.selectedFileIds);
    setSavedDraft(JSON.stringify(next));
  }, [initialCollection, dirty]);

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const confirmLeave = () => !dirty || window.confirm('Discard unsaved workspace changes?');
  const requestClose = () => {
    if (!isSaving && confirmLeave()) {
      onDirtyChange?.(false);
      onClose();
    }
  };
  const nextStep = () => {
    if (!name.trim()) {
      setError('Workspace name is required.');
      setStep(0);
      nameInputRef.current?.focus();
      return;
    }
    setError(null);
    setStep((current) => Math.min(2, current + 1));
  };

  useEffect(() => {
    if (!isEditing || activeTab === 'settings') nameInputRef.current?.focus();
    if (isDuplicating) {
      nameInputRef.current?.select();
    }
  }, [isDuplicating, isEditing, activeTab]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const workflowById = useMemo(
    () => new Map(workflows.map((w) => [w.id, w])),
    [workflows],
  );

  const selectedWorkflowRecords = useMemo(() => {
    return selectedIds
      .map((id) => workflowById.get(id))
      .filter((w): w is SavedWorkflowRecord => Boolean(w));
  }, [selectedIds, workflowById]);

  const filteredWorkflows = useMemo(
    () =>
      filterAndSortWorkflows(workflows, {
        query: workflowQuery,
        harness: workflowHarness,
        scope: workflowScope,
        sortBy: workflowSort,
        selectedIds: selectedIdSet,
        isWorkflowPublished,
        isWorkflowOwnedByUser,
      }),
    [
      workflows,
      workflowQuery,
      workflowHarness,
      workflowScope,
      workflowSort,
      selectedIdSet,
      isWorkflowPublished,
      isWorkflowOwnedByUser,
    ],
  );

  const hasActiveWorkflowFilter =
    workflowQuery.trim().length > 0 ||
    workflowScope !== 'all' ||
    workflowHarness !== 'all';

  const matchingIds = useMemo(
    () => filteredWorkflows.map((w) => w.id),
    [filteredWorkflows],
  );
  const allMatchingSelected =
    matchingIds.length > 0 && matchingIds.every((id) => selectedIdSet.has(id));

  const filteredMcpServers = useMemo(() => {
    const q = mcpQuery.trim().toLowerCase();
    return availableMcpServers.filter(
      (srv) =>
        srv.name.toLowerCase().includes(q) ||
        srv.key.toLowerCase().includes(q) ||
        (srv.description || '').toLowerCase().includes(q),
    );
  }, [availableMcpServers, mcpQuery]);

  const filteredSkills = filterWorkspaceDefinitions(availableSkills, skillQuery);
  const filteredAgents = filterWorkspaceDefinitions(availableAgents, agentQuery);
  const filteredFiles = availableFiles.filter((file) => `${file.id} ${file.name} ${file.filename} ${file.description}`.toLowerCase().includes(fileQuery.trim().toLowerCase()));

  const toggleWorkflow = (workflowId: string) => {
    setError(null);
    setSelectedIds((prev) =>
      prev.includes(workflowId)
        ? prev.filter((id) => id !== workflowId)
        : [...prev, workflowId],
    );
  };

  const handleToggleMatching = () => {
    setError(null);
    setSelectedIds((prev) =>
      computeBulkSelectUpdate(
        prev,
        matchingIds,
        allMatchingSelected ? 'deselect-matching' : 'select-matching',
      ),
    );
  };

  const handleClearSelection = () => {
    setError(null);
    setSelectedIds([]);
  };

  const resetWorkflowFilters = () => {
    setWorkflowQuery('');
    setWorkflowScope('all');
    setWorkflowHarness('all');
  };

  const toggleExtraMcp = (serverId: string) => {
    setExtraMcpIds((prev) =>
      prev.includes(serverId)
        ? prev.filter((id) => id !== serverId)
        : [...prev, serverId],
    );
  };

  const toggleExtraSkill = (skillId: string) => {
    setExtraSkillIds((prev) =>
      prev.includes(skillId)
        ? prev.filter((id) => id !== skillId)
        : [...prev, skillId],
    );
  };
  const toggleExtraAgent = (agentId: string) => {
    setExtraAgentIds((ids) => ids.includes(agentId) ? ids.filter((id) => id !== agentId) : [...ids, agentId]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!isEditing && step < 2) {
      nextStep();
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Workspace name is required.');
      nameInputRef.current?.focus();
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const savedId = await onSave({
        id: initialCollection?.id,
        name: trimmedName,
        description: description.trim(),
        workflowIds: selectedIds,
        extraMcpServerIds: extraMcpIds,
        extraSkillIds,
        extraAgentIds,
        fileIds: selectedFileIds,
        preferredHarness,
      });
      if (savedId) {
        setSavedDraft(draft);
        onDirtyChange?.(false);
        onSaved(savedId);
      } else {
        setError('Could not save the workspace. Check the database sync error and try again.');
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save the workspace.');
    } finally {
      setIsSaving(false);
    }
  };

  const slugPreview = name.trim() ? slugify(name.trim()) : 'workspace';
  const resourceTabs = (
    <div role="tablist" aria-label="Workspace resources" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-700">
      {([
        ['workflows', `Workflows (${selectedIds.length})`],
        ['agents', `Agents (${extraAgentIds.length})`],
        ['mcp', `MCP servers (${extraMcpIds.length})`],
        ['files', `Files (${selectedFileIds.length})`],
        ['skills', `Skills (${extraSkillIds.length})`],
        ['settings', 'Settings'],
      ] as const).filter(([tab]) => isEditing || tab !== 'settings').map(([tab, label]) => (
        <button key={tab} type="button" role="tab" id={`workspace-editor-tab-${tab}`} aria-selected={activeTab === tab}
          aria-controls={`workspace-editor-panel-${tab}`} onClick={() => setActiveTab(tab)}
          className={`px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 ${activeTab === tab ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-500 dark:text-slate-400'}`}>
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <section aria-label={isEditing ? 'Edit workspace' : 'Create workspace'} data-testid="workspace-editor">
      <div
        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
      >
        {!isEditing && <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2 min-w-0">
            <Layers
              className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0"
              aria-hidden="true"
            />
            <h2
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {isDuplicating ? 'Duplicate Workspace' : 'New Workspace'}
            </h2>
          </div>
          <ol aria-label="Workspace creation steps" className="flex gap-3 text-sm">
            {['Details', 'Resources', 'Review'].map((label, index) => (
              <li key={label} aria-current={step === index ? 'step' : undefined} className={`flex-1 border-b-2 pb-2 ${step === index ? 'border-blue-600 font-semibold text-blue-700 dark:text-blue-400' : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                {index + 1}. {label}
              </li>
            ))}
          </ol>
        </div>}

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {isEditing && resourceTabs}
            <div hidden={!showDetails} role={isEditing ? 'tabpanel' : undefined} id={isEditing ? 'workspace-editor-panel-settings' : undefined} aria-labelledby={isEditing ? 'workspace-editor-tab-settings' : undefined} className="space-y-4">
            {/* Name & Default Export Layout */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="collection-name-input"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Workspace Name <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {slugPreview}.zip
                  </span>
                </div>
                <input
                  ref={nameInputRef}
                  id="collection-name-input"
                  data-testid="collection-name-input"
                  type="text"
                  maxLength={200}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Core Engineering Starter Pack"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="collection-harness-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Default Export Layout
                </label>
                <select
                  id="collection-harness-select"
                  data-testid="collection-harness-select"
                  value={preferredHarness}
                  onChange={(e) =>
                    setPreferredHarness(e.target.value as CollectionHarnessPreference)
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 h-[38px]"
                >
                  <option value="auto">Auto (match workflows)</option>
                  {HARNESS_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="collection-description-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Description <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="collection-description-input"
                data-testid="collection-description-input"
                rows={2}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary for teammates downloading this bundle"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 resize-none"
              />
            </div>

            {isEditing && <p className="text-xs text-slate-500 dark:text-slate-400">Workflows retain their own harness settings. Network policy remains controlled by Settings → Security.</p>}
            </div>
            <div hidden={!showResources} className="space-y-4">
            {!isEditing && resourceTabs}

            {activeTab !== 'workflows' && activeTab !== 'settings' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Select resources for global workspace configuration. Workflow assignments do not select resources here.</p>
            )}
            <div role="tabpanel" id="workspace-editor-panel-agents" aria-labelledby="workspace-editor-tab-agents" hidden={activeTab !== 'agents'} className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">Select Library agents to include in the workspace export.</p>
              <input type="search" aria-label="Search workspace agents" placeholder="Search agents..." value={agentQuery} onChange={(event) => setAgentQuery(event.target.value)} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md" />
              <div data-testid="collection-extra-agents-list" className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAgents.length === 0 ? <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">No matching agents.</p> : filteredAgents.map((agent) => (
                  <label key={agent.id} className="flex items-start gap-2.5 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <input type="checkbox" checked={extraAgentIds.includes(agent.id)} onChange={() => toggleExtraAgent(agent.id)} className="mt-0.5 rounded text-blue-600 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{agent.name}</span>
                        <code className="text-[11px] text-slate-500 dark:text-slate-400">{agent.filename}</code>
                      </span>
                      {agent.description && <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{agent.description}</span>}
                    </span>
                  </label>
                ))}
              </div>
              {extraAgentIds.filter((id) => !availableAgents.some((agent) => agent.id === id)).map((id) => (
                <div key={id} role="alert" className="flex justify-between gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <span>Unavailable agent ({id})</span>
                  <button type="button" onClick={() => toggleExtraAgent(id)}>Remove from workspace</button>
                </div>
              ))}
            </div>

            {/* Included Workflows (Searchable, Filterable, Sortable Picker) */}
            <div role="tabpanel" id="workspace-editor-panel-workflows" aria-labelledby="workspace-editor-tab-workflows" hidden={activeTab !== 'workflows'} className="space-y-2">
              {selectedIds.filter((id) => !workflowById.has(id)).map((id) => (
                <div key={id} role="alert" className="flex justify-between gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <span>Unavailable workflow ({id})</span>
                  <button type="button" onClick={() => toggleWorkflow(id)}>Remove from workspace</button>
                </div>
              ))}
              {onCreateWorkflow && (
                <button type="button" onClick={() => { if (confirmLeave()) onCreateWorkflow(); }} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Create workflow
                </button>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Included Workflows ({selectedIds.length}
                  {workflows.length > 0 ? ` of ${workflows.length}` : ''})
                </span>
                <div className="flex items-center gap-3">
                  {matchingIds.length > 0 && (
                    <button
                      type="button"
                      data-testid="collection-select-matching-btn"
                      onClick={handleToggleMatching}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      {hasActiveWorkflowFilter
                        ? allMatchingSelected
                          ? `Deselect matching (${matchingIds.length})`
                          : `Select matching (${matchingIds.length})`
                        : allMatchingSelected
                          ? 'Deselect all'
                          : 'Select all'}
                    </button>
                  )}
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      data-testid="collection-clear-selection-btn"
                      onClick={handleClearSelection}
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Selected workflows audit strip */}
              {selectedWorkflowRecords.length > 0 && (
                <div
                  data-testid="collection-selected-strip"
                  className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 max-h-24 overflow-y-auto"
                >
                  {selectedWorkflowRecords.map((rec) => {
                    const label = rec.state.workflow.title || 'Untitled AI Pipeline';
                    return (
                      <span
                        key={`sel-${rec.id}`}
                        className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 text-[11px] font-medium bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded max-w-[220px]"
                      >
                        <span className="truncate">{label}</span>
                        {onOpenWorkflow && (
                          <button type="button" onClick={() => { if (confirmLeave()) onOpenWorkflow(rec.id); }} aria-label={`Open workflow ${label}`} className="text-blue-700 dark:text-blue-400 hover:underline">
                            Open
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleWorkflow(rec.id)}
                          aria-label={`Remove ${label} from workspace`}
                          className="p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Search, scope, harness, and sort toolbar */}
              <div className="space-y-1.5">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="collection-workflow-search"
                    value={workflowQuery}
                    onChange={(e) => setWorkflowQuery(e.target.value)}
                    placeholder="Search workflows by name, ID, or description..."
                    aria-label="Search workflows"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Filter workflows by scope"
                    className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
                  >
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'selected', label: `Selected (${selectedIds.length})` },
                        { id: 'mine', label: 'Mine' },
                      ] as const
                    ).map((tab) => {
                      const active = workflowScope === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setWorkflowScope(tab.id)}
                          className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Filter workflows by harness"
                      data-testid="collection-workflow-harness-filter"
                      value={workflowHarness}
                      onChange={(e) =>
                        setWorkflowHarness(e.target.value as WorkflowHarnessFilter)
                      }
                      className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                    >
                      <option value="all">All harnesses</option>
                      <option value="opencode">OpenCode</option>
                      <option value="github-claude">GitHub / Claude</option>
                    </select>

                    <select
                      aria-label="Sort workflows"
                      data-testid="collection-workflow-sort"
                      value={workflowSort}
                      onChange={(e) =>
                        setWorkflowSort(e.target.value as WorkflowSortOption)
                      }
                      className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                    >
                      <option value="selected-first">Selected first</option>
                      <option value="updated-desc">Recently updated</option>
                      <option value="title-asc">Name A–Z</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Workflow checkbox list */}
              <div
                data-testid="collection-workflow-list"
                className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto"
              >
                {filteredWorkflows.length === 0 ? (
                  <div className="px-3 py-5 text-center space-y-1.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No workflows match the current filter.
                    </p>
                    {hasActiveWorkflowFilter && (
                      <button
                        type="button"
                        onClick={resetWorkflowFilters}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  filteredWorkflows.map((rec) => {
                    const checked = selectedIdSet.has(rec.id);
                    const wfSlug = slugify(
                      rec.state.workflow.slug || rec.state.workflow.title || rec.id,
                    );
                    const wfHarness = rec.state.workflow.targetHarness || 'opencode';
                    const published = isWorkflowPublished
                      ? isWorkflowPublished(rec.id)
                      : true;

                    return (
                      <label
                        key={rec.id}
                        className={`flex items-start gap-2.5 px-3 py-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50/40 dark:bg-blue-950/25'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWorkflow(rec.id)}
                          className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {rec.state.workflow.title || 'Untitled AI Pipeline'}
                            </span>
                            <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {wfSlug}
                            </code>
                          </div>
                          {rec.state.workflow.description && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {rec.state.workflow.description}
                            </p>
                          )}
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            <span>{getWorkflowHarnessLabel(wfHarness)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.state.stations.length} stations</span>
                            {!published && checked && (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-sans">
                                <HardDrive className="w-3 h-3" aria-hidden="true" />
                                Will publish to DB
                              </span>
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* Extra MCP Servers */}
            <div role="tabpanel" id="workspace-editor-panel-mcp" aria-labelledby="workspace-editor-tab-mcp" hidden={activeTab !== 'mcp'} className="space-y-2">
              {extraMcpIds.filter((id) => !availableMcpServers.some((server) => server.id === id)).map((id) => (
                <div key={id} role="alert" className="flex justify-between gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <span>Unavailable MCP server ({id})</span>
                  <button type="button" onClick={() => toggleExtraMcp(id)}>Remove from workspace</button>
                </div>
              ))}
              {onCreateMcpServer && (
                <button type="button" onClick={onCreateMcpServer} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> New MCP configuration in Library
                </button>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">Add Library configurations as global workspace resources.</p>
              <div>
                <button
                  type="button"
                  data-testid="collection-extra-mcp-toggle"
                  aria-expanded={mcpExpanded}
                  onClick={() => setMcpExpanded((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {mcpExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    )}
                    <Server className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    MCP Servers
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {extraMcpIds.length} global
                  </span>
                </button>

                {mcpExpanded && (
                  <div className="mt-2 space-y-2">
                      <div className="relative">
                        <Search
                          className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={mcpQuery}
                          onChange={(e) => setMcpQuery(e.target.value)}
                          placeholder="Filter MCP servers..."
                          aria-label="Search workspace MCP servers"
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                        />
                      </div>

                    <div
                      data-testid="collection-extra-mcp-list"
                      className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800"
                    >
                      {filteredMcpServers.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          No matching MCP servers.
                        </p>
                      ) : (
                        filteredMcpServers.map((srv) => {
                          const checked = extraMcpIds.includes(srv.id);
                          return (
                            <label
                              key={srv.id}
                              className={`flex items-start gap-2.5 px-3 py-2 transition-colors ${
                                checked
                                    ? 'bg-blue-50/40 dark:bg-blue-950/25 cursor-pointer'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleExtraMcp(srv.id)}
                                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 disabled:opacity-60 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {srv.name}
                                  </span>
                                  <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {srv.key}
                                  </code>
                                </div>
                                {srv.description && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {srv.description}
                                  </p>
                                )}
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Extra Skills */}
            <div role="tabpanel" id="workspace-editor-panel-skills" aria-labelledby="workspace-editor-tab-skills" hidden={activeTab !== 'skills'}>
              {extraSkillIds.filter((id) => !availableSkills.some((skill) => skill.id === id)).map((id) => (
                <div key={id} role="alert" className="flex justify-between gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <span>Unavailable skill ({id})</span>
                  <button type="button" onClick={() => toggleExtraSkill(id)}>Remove from workspace</button>
                </div>
              ))}
              <div>
                <button
                  type="button"
                  data-testid="collection-extra-skills-toggle"
                  aria-expanded={skillsExpanded}
                  onClick={() => setSkillsExpanded((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {skillsExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    )}
                    <Wrench className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    Skills
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {extraSkillIds.length} global
                  </span>
                </button>

                {skillsExpanded && (
                  <div className="mt-2 space-y-2">
                      <div className="relative">
                        <Search
                          className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={skillQuery}
                          onChange={(e) => setSkillQuery(e.target.value)}
                          placeholder="Filter skills..."
                          aria-label="Search workspace skills"
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                        />
                      </div>

                    <div
                      data-testid="collection-extra-skills-list"
                      className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800"
                    >
                      {filteredSkills.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          No matching skills.
                        </p>
                      ) : (
                        filteredSkills.map((skill) => {
                          const checked = extraSkillIds.includes(skill.id);
                          return (
                            <label
                              key={skill.id}
                              className={`flex items-start gap-2.5 px-3 py-2 transition-colors ${
                                checked
                                    ? 'bg-blue-50/40 dark:bg-blue-950/25 cursor-pointer'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleExtraSkill(skill.id)}
                                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 disabled:opacity-60 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {skill.name}
                                  </span>
                                  <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {skill.filename}
                                  </code>
                                </div>
                                {skill.description && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {skill.description}
                                  </p>
                                )}
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div role="tabpanel" id="workspace-editor-panel-files" aria-labelledby="workspace-editor-tab-files" hidden={activeTab !== 'files'} className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">Workspace files are exported without assigning them to every workflow or station.</p>
              {onUploadFile && (
                <button type="button" onClick={onUploadFile} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Upload file to Library
                </button>
              )}
              <input type="search" aria-label="Search workspace files" placeholder="Search Library files..." value={fileQuery} onChange={(event) => setFileQuery(event.target.value)} className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800" />
              {filteredFiles.length === 0 && <p className="text-xs text-slate-500 dark:text-slate-400">No matching files.</p>}
              {filteredFiles.map((file) => (
                <label key={file.id} className="flex items-start gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded cursor-pointer">
                  <input type="checkbox" checked={selectedFileIds.includes(file.id)} onChange={(event) => setSelectedFileIds((ids) => event.target.checked ? [...ids, file.id] : ids.filter((id) => id !== file.id))} className="mt-0.5 rounded text-blue-600" />
                  <Paperclip className="w-3.5 h-3.5 mt-0.5 text-slate-400" aria-hidden="true" />
                  <span className="min-w-0 text-xs text-slate-700 dark:text-slate-300">
                    <span className="block font-medium">{file.name}</span>
                    <span className="block text-slate-500 dark:text-slate-400">{file.filename}{file.description ? ` — ${file.description}` : ''}</span>
                  </span>
                </label>
              ))}
              {selectedFileIds.filter((id) => !availableFiles.some((file) => file.id === id)).map((id) => (
                <div key={id} role="alert" className="flex justify-between gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <span>Unavailable file ({id})</span>
                  <button type="button" onClick={() => setSelectedFileIds((ids) => ids.filter((fileId) => fileId !== id))}>Remove from workspace</button>
                </div>
              ))}
            </div>

            </div>

            {!isEditing && step === 2 && (
              <section aria-label="Workspace review" className="space-y-4">
                <h3 className="font-semibold">{name.trim()}</h3>
                {description.trim() && <p className="text-sm text-slate-600 dark:text-slate-400">{description.trim()}</p>}
                <p className="text-sm">Default export layout: {preferredHarness === 'auto' ? 'Auto (match workflows)' : HARNESS_PRESETS.find((preset) => preset.id === preferredHarness)?.label}</p>
                {([
                  ['Workflows', selectedIds.map((id) => workflowById.get(id)?.state.workflow.title || `Unavailable workflow (${id})`)],
                  ['Agents', extraAgentIds.map((id) => availableAgents.find((agent) => agent.id === id)?.name || `Unavailable agent (${id})`)],
                  ['MCP servers', extraMcpIds.map((id) => availableMcpServers.find((server) => server.id === id)?.name || `Unavailable MCP server (${id})`)],
                  ['Files', selectedFileIds.map((id) => availableFiles.find((file) => file.id === id)?.name || `Unavailable file (${id})`)],
                  ['Skills', extraSkillIds.map((id) => availableSkills.find((skill) => skill.id === id)?.name || `Unavailable skill (${id})`)],
                ] as const).map(([label, names]) => (
                  <div key={label}>
                    <h4 className="text-sm font-medium">{label} ({names.length})</h4>
                    {names.length ? <ul className="mt-1 list-disc pl-5 text-sm text-slate-600 dark:text-slate-400">{names.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="text-sm text-slate-500">None selected</p>}
                  </div>
                ))}
                {!selectedIds.length && !selectedFileIds.length && !extraMcpIds.length && !extraSkillIds.length && !extraAgentIds.length && <p className="text-sm text-slate-500">You can add resources after creating this workspace.</p>}
              </section>
            )}

            {error && (
              <p
                role="alert"
                className="text-xs text-red-600 dark:text-red-400 font-medium"
              >
                {error}
              </p>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-3 shrink-0 rounded-b-lg">
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {selectedIds.length} {selectedIds.length === 1 ? 'workflow' : 'workflows'}
              {selectedFileIds.length > 0 ? ` · ${selectedFileIds.length} files` : ''}
              {extraMcpIds.length > 0 ? ` · ${extraMcpIds.length} MCP` : ''}
              {extraAgentIds.length > 0 ? ` · ${extraAgentIds.length} ${extraAgentIds.length === 1 ? 'agent' : 'agents'}` : ''}
              {extraSkillIds.length > 0
                ? ` · ${extraSkillIds.length} ${extraSkillIds.length === 1 ? 'skill' : 'skills'}`
                : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={requestClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md disabled:opacity-50"
              >
                {isEditing ? 'Back to workspaces' : 'Cancel'}
              </button>
              {!isEditing && step > 0 && <button type="button" disabled={isSaving} onClick={() => { setError(null); setStep((current) => current - 1); }} className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md">Back</button>}
              {!isEditing && step === 1 && <button type="button" onClick={() => setStep(2)} className="px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-400">Skip for now</button>}
              {(isEditing || step === 2) ? <button
                type="submit"
                data-testid="save-collection-submit-btn"
                disabled={isSaving || (isEditing && !dirty)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isSaving
                  ? 'Saving...'
                  : isEditing
                    ? 'Save Changes'
                    : isDuplicating
                      ? 'Save Copy'
                      : 'Create Workspace'}
              </button> : <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md">Next</button>}
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
