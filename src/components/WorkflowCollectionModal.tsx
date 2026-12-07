import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  HardDrive,
  Layers,
  Search,
  Server,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CollectionHarnessPreference,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
import { HARNESS_PRESETS } from '../utils/harnessPresets';
import { slugify } from '../utils/markdownParser';
import { collectWorkflowReferencedIds } from '../utils/multiWorkflowExporter';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';

export interface WorkflowCollectionInput {
  id?: string;
  name: string;
  description: string;
  workflowIds: string[];
  extraMcpServerIds: string[];
  extraSkillIds: string[];
  preferredHarness: CollectionHarnessPreference;
}

interface WorkflowCollectionModalProps {
  initialCollection: WorkflowCollection | null;
  duplicateFrom?: WorkflowCollection | null;
  initialWorkflowIds?: string[];
  workflows: SavedWorkflowRecord[];
  availableSkills: MarkdownDefinition[];
  availableMcpServers: McpServerConfig[];
  isWorkflowPublished?: (workflowId: string) => boolean;
  onSave: (input: WorkflowCollectionInput) => Promise<boolean>;
  onClose: () => void;
}

function buildDuplicateName(sourceName: string): string {
  const cleaned = sourceName.trim().replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
  return `${cleaned || 'Collection'} (Copy)`;
}

export function WorkflowCollectionModal({
  initialCollection,
  duplicateFrom = null,
  initialWorkflowIds,
  workflows,
  availableSkills,
  availableMcpServers,
  isWorkflowPublished,
  onSave,
  onClose,
}: WorkflowCollectionModalProps) {
  const isEditing = Boolean(initialCollection);
  const isDuplicating = !isEditing && Boolean(duplicateFrom);
  const seed = initialCollection ?? duplicateFrom;
  const nameInputRef = useRef<HTMLInputElement | null>(null);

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
      return seed.workflowIds.filter((id) => validSet.has(id));
    }
    if (initialWorkflowIds && initialWorkflowIds.length > 0) {
      return initialWorkflowIds.filter((id) => validSet.has(id));
    }
    return workflows.length > 0 ? [workflows[0].id] : [];
  });

  const [extraMcpIds, setExtraMcpIds] = useState<string[]>(() => {
    const validMcp = new Set(availableMcpServers.map((s) => s.id));
    return (seed?.extraMcpServerIds || []).filter((id) => validMcp.has(id));
  });
  const [extraSkillIds, setExtraSkillIds] = useState<string[]>(() => {
    const validSkills = new Set(availableSkills.map((d) => d.id));
    return (seed?.extraSkillIds || []).filter((id) => validSkills.has(id));
  });

  const [mcpExpanded, setMcpExpanded] = useState(
    () => (seed?.extraMcpServerIds?.length ?? 0) > 0,
  );
  const [skillsExpanded, setSkillsExpanded] = useState(
    () => (seed?.extraSkillIds?.length ?? 0) > 0,
  );
  const [skillQuery, setSkillQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    nameInputRef.current?.focus();
    if (isDuplicating) {
      nameInputRef.current?.select();
    }
  }, [isDuplicating]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSaving, onClose]);

  const selectedWorkflowRecords = useMemo(() => {
    const idSet = new Set(selectedIds);
    return workflows.filter((w) => idSet.has(w.id));
  }, [workflows, selectedIds]);

  const inherited = useMemo(
    () => collectWorkflowReferencedIds(selectedWorkflowRecords),
    [selectedWorkflowRecords],
  );

  const filteredSkills = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    if (!q) return availableSkills;
    return availableSkills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.filename.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [availableSkills, skillQuery]);

  // Count only standalone extras not already pulled in by selected workflows
  const standaloneExtraMcpCount = useMemo(
    () => extraMcpIds.filter((id) => !inherited.mcpServerIds.has(id)).length,
    [extraMcpIds, inherited.mcpServerIds],
  );
  const standaloneExtraSkillCount = useMemo(
    () => extraSkillIds.filter((id) => !inherited.skillIds.has(id)).length,
    [extraSkillIds, inherited.skillIds],
  );

  const toggleWorkflow = (workflowId: string) => {
    setError(null);
    setSelectedIds((prev) =>
      prev.includes(workflowId)
        ? prev.filter((id) => id !== workflowId)
        : [...prev, workflowId],
    );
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Collection name is required.');
      nameInputRef.current?.focus();
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one workflow for this collection.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const ok = await onSave({
        id: initialCollection?.id,
        name: trimmedName,
        description: description.trim(),
        workflowIds: selectedIds,
        extraMcpServerIds: extraMcpIds.filter((id) => !inherited.mcpServerIds.has(id)),
        extraSkillIds: extraSkillIds.filter((id) => !inherited.skillIds.has(id)),
        preferredHarness,
      });
      if (ok) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const slugPreview = name.trim() ? slugify(name.trim()) : 'workflow-collection';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workflow-collection-modal-title"
      data-testid="workflow-collection-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers
              className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0"
              aria-hidden="true"
            />
            <h2
              id="workflow-collection-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {isEditing
                ? 'Edit Collection'
                : isDuplicating
                  ? 'Duplicate Collection'
                  : 'New Workflow Collection'}
            </h2>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close collection modal"
            className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* Name */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="collection-name-input"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Collection Name <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  {slugPreview}.zip
                </span>
              </div>
              <input
                ref={nameInputRef}
                id="collection-name-input"
                data-testid="collection-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Core Engineering Starter Pack"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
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
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary for teammates downloading this bundle"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 resize-none"
              />
            </div>

            {/* Default Export Layout */}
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
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                <option value="auto">Auto (match included workflows)</option>
                {HARNESS_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Included Workflows */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Included Workflows ({selectedIds.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === workflows.length
                        ? []
                        : workflows.map((w) => w.id),
                    )
                  }
                  className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  {selectedIds.length === workflows.length ? 'Clear all' : 'Select all'}
                </button>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {workflows.map((rec) => {
                  const checked = selectedIds.includes(rec.id);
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
                })}
              </div>
            </div>

            {/* Extra MCP Servers */}
            {availableMcpServers.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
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
                    Extra MCP Servers
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {standaloneExtraMcpCount > 0 ? `+${standaloneExtraMcpCount} attached` : 'Optional'}
                  </span>
                </button>

                {mcpExpanded && (
                  <div
                    data-testid="collection-extra-mcp-list"
                    className="mt-2 border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto"
                  >
                    {availableMcpServers.map((srv) => {
                      const isInherited = inherited.mcpServerIds.has(srv.id);
                      const checked = isInherited || extraMcpIds.includes(srv.id);
                      return (
                        <label
                          key={srv.id}
                          className={`flex items-start gap-2.5 px-3 py-2 transition-colors ${
                            isInherited
                              ? 'bg-slate-50/70 dark:bg-slate-800/30 cursor-default'
                              : checked
                                ? 'bg-blue-50/40 dark:bg-blue-950/25 cursor-pointer'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isInherited}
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
                              {isInherited && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  · Included by workflow
                                </span>
                              )}
                            </div>
                            {srv.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {srv.description}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Extra Skills */}
            {availableSkills.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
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
                    Extra Skills
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {standaloneExtraSkillCount > 0 ? `+${standaloneExtraSkillCount} attached` : 'Optional'}
                  </span>
                </button>

                {skillsExpanded && (
                  <div className="mt-2 space-y-2">
                    {availableSkills.length > 5 && (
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
                          aria-label="Filter extra skills"
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    )}

                    <div
                      data-testid="collection-extra-skills-list"
                      className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto"
                    >
                      {filteredSkills.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          No matching skills.
                        </p>
                      ) : (
                        filteredSkills.map((skill) => {
                          const isInherited = inherited.skillIds.has(skill.id);
                          const checked = isInherited || extraSkillIds.includes(skill.id);
                          return (
                            <label
                              key={skill.id}
                              className={`flex items-start gap-2.5 px-3 py-2 transition-colors ${
                                isInherited
                                  ? 'bg-slate-50/70 dark:bg-slate-800/30 cursor-default'
                                  : checked
                                    ? 'bg-blue-50/40 dark:bg-blue-950/25 cursor-pointer'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isInherited}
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
                                  {isInherited && (
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      · Included by workflow
                                    </span>
                                  )}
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
              {standaloneExtraMcpCount > 0 ? ` · +${standaloneExtraMcpCount} MCP` : ''}
              {standaloneExtraSkillCount > 0
                ? ` · +${standaloneExtraSkillCount} ${standaloneExtraSkillCount === 1 ? 'skill' : 'skills'}`
                : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-collection-submit-btn"
                disabled={isSaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isSaving
                  ? 'Saving...'
                  : isEditing
                    ? 'Save Changes'
                    : isDuplicating
                      ? 'Save Copy'
                      : 'Create Collection'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
