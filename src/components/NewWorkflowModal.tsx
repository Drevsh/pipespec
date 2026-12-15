import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Layers,
  PlusSquare,
  Terminal,
  X,
} from 'lucide-react';
import { PIPELINE_PRESETS, type PipelinePreset } from '../data/starterLibrary';
import type { MarkdownDefinition, WorkflowHarness } from '../types/pipeline';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import { slugify } from '../utils/markdownParser';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';

export interface CreateWorkflowInput {
  title: string;
  slug: string;
  description: string;
  targetHarness: WorkflowHarness;
  presetId: string | 'blank';
  sourceWorkflowId?: string;
  workspaceId?: string;
}

interface NewWorkflowModalProps {
  definitions: MarkdownDefinition[];
  existingWorkflows?: SavedWorkflowRecord[];
  initialHarness: WorkflowHarness;
  initialPresetId?: string | 'blank';
  initialSourceWorkflowId?: string;
  onCreate: (input: CreateWorkflowInput) => void | Promise<void>;
  onLoadPreset?: (preset: PipelinePreset, targetHarness: WorkflowHarness) => void;
  onClose: () => void;
}

const HARNESS_OPTIONS: {
  id: WorkflowHarness;
  title: string;
  subtitle: string;
  paths: string;
}[] = [
  {
    id: 'opencode',
    title: 'OpenCode',
    subtitle: 'Agents with mode, provider/model, and boolean tool maps; OpenCode-compatible SKILL.md.',
    paths: '.opencode/agents/*.md · .opencode/skills/<name>/SKILL.md',
  },
  {
    id: 'github-claude',
    title: 'GitHub / Claude',
    subtitle: 'Subagents with tool allowlists and permissionMode; Claude Code / Copilot SKILL.md.',
    paths: '.claude/agents/*.md · .github/skills/<name>/SKILL.md',
  },
];

type StartChoice =
  | { kind: 'blank' }
  | { kind: 'preset'; presetId: string }
  | { kind: 'workflow'; workflowId: string };

export function NewWorkflowModal({
  definitions,
  existingWorkflows = [],
  initialHarness,
  initialPresetId = 'blank',
  initialSourceWorkflowId,
  onCreate,
  onLoadPreset,
  onClose,
}: NewWorkflowModalProps) {
  const initialSource = initialSourceWorkflowId
    ? existingWorkflows.find((w) => w.id === initialSourceWorkflowId)
    : undefined;

  const [targetHarness, setTargetHarness] = useState<WorkflowHarness>(
    initialSource?.state.workflow.targetHarness || initialHarness,
  );
  const [startChoice, setStartChoice] = useState<StartChoice>(() => {
    if (initialSource) {
      return { kind: 'workflow', workflowId: initialSource.id };
    }
    if (initialPresetId && initialPresetId !== 'blank') {
      return { kind: 'preset', presetId: initialPresetId };
    }
    return { kind: 'blank' };
  });

  const [title, setTitle] = useState(() => {
    if (initialSource) {
      return `${initialSource.state.workflow.title} v2`;
    }
    if (initialPresetId === 'blank') return 'Untitled AI Pipeline';
    return PIPELINE_PRESETS.find((p) => p.id === initialPresetId)?.name || 'Untitled AI Pipeline';
  });
  const [slug, setSlug] = useState(() => {
    if (initialSource) {
      return slugify(`${initialSource.state.workflow.slug || initialSource.state.workflow.title}-v2`);
    }
    if (initialPresetId === 'blank') return 'untitled-ai-pipeline';
    const presetName =
      PIPELINE_PRESETS.find((p) => p.id === initialPresetId)?.name || 'Untitled AI Pipeline';
    return slugify(presetName);
  });
  const [titleTouched, setTitleTouched] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState(
    initialSource?.state.workflow.description || '',
  );
  const [workflowQuery, setWorkflowQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isCreating) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreating, onClose]);
  const filteredExistingWorkflows = existingWorkflows.filter((wf) =>
    `${wf.state.workflow.title} ${wf.state.workflow.slug}`.toLowerCase().includes(workflowQuery.trim().toLowerCase()),
  );

  const harnessStats = useMemo(() => {
    const countFor = (harness: WorkflowHarness) => ({
      agents: definitions.filter(
        (d) => d.kind === 'agent' && isDefinitionCompatibleWithHarness(d, harness),
      ).length,
      skills: definitions.filter(
        (d) => d.kind === 'skill' && isDefinitionCompatibleWithHarness(d, harness),
      ).length,
    });
    return {
      opencode: countFor('opencode'),
      'github-claude': countFor('github-claude'),
    };
  }, [definitions]);

  const applySuggestedNameAndSlug = (nextName: string) => {
    if (!titleTouched) {
      setTitle(nextName);
      if (!slugTouched) {
        setSlug(slugify(nextName));
      }
    }
  };

  const handleSelectChoice = (choice: StartChoice) => {
    setStartChoice(choice);
    if (choice.kind === 'blank') {
      applySuggestedNameAndSlug('Untitled AI Pipeline');
    } else if (choice.kind === 'preset') {
      const found = PIPELINE_PRESETS.find((p) => p.id === choice.presetId);
      if (found) applySuggestedNameAndSlug(found.name);
    } else {
      const found = existingWorkflows.find((w) => w.id === choice.workflowId);
      if (found) {
        applySuggestedNameAndSlug(`${found.state.workflow.title} v2`);
        if (!description.trim() && found.state.workflow.description) {
          setDescription(found.state.workflow.description);
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    const cleanTitle = title.trim() || 'Untitled AI Pipeline';
    const cleanSlug = slugify(slug.trim() || cleanTitle);
    setIsCreating(true);
    try {
      await onCreate({
        title: cleanTitle,
        slug: cleanSlug,
        description: description.trim(),
        targetHarness,
        presetId: startChoice.kind === 'preset' ? startChoice.presetId : 'blank',
        sourceWorkflowId: startChoice.kind === 'workflow' ? startChoice.workflowId : undefined,
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-workflow-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="new-workflow-modal-title"
              data-tour="new-workflow-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Create New Workflow
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new workflow modal"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1: Target Harness Selection */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Target AI Harness
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HARNESS_OPTIONS.map((option) => {
                const selected = targetHarness === option.id;
                const stats = harnessStats[option.id];
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`new-workflow-harness-${option.id}`}
                    title={option.subtitle}
                    onClick={() => setTargetHarness(option.id)}
                    className={`text-left p-3.5 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      selected
                        ? 'border-blue-600 dark:border-blue-500 bg-blue-50/60 dark:bg-blue-950/35 ring-1 ring-blue-600/20 dark:ring-blue-500/30'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Terminal
                          className={`w-3.5 h-3.5 ${
                            selected
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                        {option.title}
                      </span>
                      {selected && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-600 text-white shrink-0">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      {option.paths}
                    </div>
                    <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 font-mono tabular-nums text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {stats.agents} compatible agents · {stats.skills} compatible skills
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Step 2: Workflow Identity (Name & ID) */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-workflow-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Workflow Name
                </label>
                <input
                  id="new-workflow-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setTitle(nextTitle);
                    setTitleTouched(true);
                    if (!slugTouched) {
                      setSlug(slugify(nextTitle));
                    }
                  }}
                  placeholder="e.g. PR Review & Release Pipeline"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-workflow-slug"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Workflow ID
                </label>
                <input
                  id="new-workflow-slug"
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value);
                    setSlugTouched(true);
                  }}
                  onBlur={() => setSlug(slugify(slug || title))}
                  placeholder="e.g. pr-review-release"
                  className="w-full px-3 py-2 font-mono text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="new-workflow-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Description (optional)
              </label>
              <input
                id="new-workflow-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize what this workflow automates..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Step 3: Starting Structure (Blank, Templates, or Previous Workflows) */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Starting Canvas
            </legend>
            <div className="space-y-2">
              <button
                type="button"
                role="radio"
                aria-checked={startChoice.kind === 'blank'}
                data-testid="new-workflow-start-blank"
                onClick={() => handleSelectChoice({ kind: 'blank' })}
                className={`w-full text-left px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                  startChoice.kind === 'blank'
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlusSquare className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Blank Canvas
                  </div>
                </div>
                {startChoice.kind === 'blank' && (
                  <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {PIPELINE_PRESETS.map((preset) => {
                const selected =
                  startChoice.kind === 'preset' && startChoice.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`new-workflow-start-${preset.id}`}
                    onClick={() => handleSelectChoice({ kind: 'preset', presetId: preset.id })}
                    className={`w-full text-left px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                      selected
                        ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Template: {preset.name}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {preset.description}
                        </div>
                      </div>
                    </div>
                    {selected && (
                      <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}

              {existingWorkflows.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Or clone from a previous workflow
                  </div>
                  <input
                    type="search"
                    aria-label="Search workflows to clone"
                    placeholder="Search workflows..."
                    value={workflowQuery}
                    onChange={(e) => setWorkflowQuery(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <div className="max-h-60 overflow-y-auto space-y-2">
                  {filteredExistingWorkflows.map((wf) => {
                    const selected =
                      startChoice.kind === 'workflow' && startChoice.workflowId === wf.id;
                    const wfSlug = slugify(wf.state.workflow.slug || wf.state.workflow.title);
                    return (
                      <button
                        key={wf.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`new-workflow-from-existing-${wfSlug}`}
                        onClick={() => handleSelectChoice({ kind: 'workflow', workflowId: wf.id })}
                        className={`w-full text-left px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                          selected
                            ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Copy className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {wf.state.workflow.title}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                              {wfSlug} · {getWorkflowHarnessLabel(wf.state.workflow.targetHarness || 'opencode')} · {wf.state.stations.length} stations
                            </div>
                          </div>
                        </div>
                        {selected && (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                  {filteredExistingWorkflows.length === 0 && <p className="text-xs text-slate-500">No workflows found.</p>}
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          {/* Footer actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            {startChoice.kind === 'preset' && onLoadPreset && (
              <button
                type="button"
                title="Replace the current editor workflow with this template"
                onClick={() => {
                  const preset = PIPELINE_PRESETS.find((item) => item.id === startChoice.presetId);
                  if (preset) {
                    onClose();
                    onLoadPreset(preset, targetHarness);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                Load into current editor
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="create-workflow-submit"
              disabled={isCreating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-50"
            >
              {isCreating ? 'Creating...' : 'Create Workflow'}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
