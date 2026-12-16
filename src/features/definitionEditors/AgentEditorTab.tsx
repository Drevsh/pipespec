import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe, Wrench } from 'lucide-react';
import type { CanvasStation, MarkdownDefinition, WorkflowHarness } from '../../types/pipeline';
import {
  buildStandardFrontmatterTemplate,
  validateDefinitionFrontmatter,
  type FrontmatterStandard,
} from '../../utils/frontmatterValidator';
import {
  extractTagsFromMeta,
  getExportFolder,
  normalizeFilename,
  normalizeTag,
  normalizeTags,
  parseFrontmatter,
  parseMarkdownDefinition,
  slugify,
  upsertFrontmatterTags,
} from '../../utils/markdownParser';
import {
  DefinitionEditorShell,
  FrontmatterValidationSection,
  mergePendingTagDraft,
  TagListEditor,
  type EditorMarkdownMode,
  type ValidationTarget,
} from './EditorSharedControls';
import {
  extractAgentFrontmatterFields,
  upsertFrontmatterScalar,
} from './frontmatterSync';

export interface AgentEditorTabProps {
  tabId: string;
  initialDefinition: MarkdownDefinition | null;
  initialMarkdownView?: 'source' | 'preview';
  workflowHarness: WorkflowHarness;
  isActive: boolean;
  isReadOnly: boolean;
  readOnlyReason?: string;
  isGloballyAssigned: boolean;
  assignedStations: CanvasStation[];
  onSave: (def: MarkdownDefinition, isNew: boolean) => Promise<boolean>;
  onDelete?: (defId: string) => void;
  onClose: () => void;
  onTabMetaChange: (patch: { title?: string; isDirty?: boolean }) => void;
  onJumpToCanvasStation: (stationId: string) => void;
}

export function AgentEditorTab({
  initialDefinition,
  initialMarkdownView,
  workflowHarness,
  isActive,
  isReadOnly,
  readOnlyReason,
  isGloballyAssigned,
  assignedStations,
  onSave,
  onDelete,
  onClose,
  onTabMetaChange,
  onJumpToCanvasStation,
}: AgentEditorTabProps) {
  const isNew = !initialDefinition;

  const makeInitialContent = (targetName: string, targetTags: string[]) =>
    buildStandardFrontmatterTemplate('agent', workflowHarness, targetName, targetTags);

  const [name, setName] = useState(initialDefinition?.name || '');
  const [filename, setFilename] = useState(initialDefinition?.filename || '');
  const [tags, setTags] = useState<string[]>(initialDefinition?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [content, setContent] = useState(
    initialDefinition?.content || makeInitialContent('', []),
  );
  const [contentTouched, setContentTouched] = useState(!isNew);
  const [markdownMode, setMarkdownMode] = useState<EditorMarkdownMode>(
    initialMarkdownView || 'source',
  );
  const [validationTarget, setValidationTarget] = useState<ValidationTarget>(
    isNew ? workflowHarness : 'either',
  );
  const [activeSpecTab, setActiveSpecTab] = useState<FrontmatterStandard>(workflowHarness);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [savedSnapshot, setSavedSnapshot] = useState(() => ({
    name: initialDefinition?.name || '',
    filename: initialDefinition?.filename || '',
    content: initialDefinition?.content || makeInitialContent('', []),
    tagsKey: (initialDefinition?.tags || []).join(','),
  }));

  const isDirty =
    !isReadOnly &&
    (name !== savedSnapshot.name ||
      filename !== savedSnapshot.filename ||
      content !== savedSnapshot.content ||
      tags.join(',') !== savedSnapshot.tagsKey);

  useEffect(() => {
    onTabMetaChange({
      title: name.trim() || (isNew ? 'New AI Agent' : initialDefinition?.name || 'AI Agent'),
      isDirty,
    });
  }, [name, isNew, initialDefinition?.name, isDirty, onTabMetaChange]);

  const validationReport = useMemo(
    () => validateDefinitionFrontmatter('agent', content),
    [content],
  );

  const agentFields = useMemo(
    () => extractAgentFrontmatterFields(content),
    [content],
  );

  const handleMarkdownChange = (nextContent: string) => {
    setContent(nextContent);
    setContentTouched(true);
    setError(null);
    const parsed = parseFrontmatter(nextContent);
    if (parsed.hasFrontmatter) {
      setTags(extractTagsFromMeta(parsed.meta));
    }
  };

  const handleFrontmatterScalarChange = (key: string, value: string) => {
    if (isReadOnly) return;
    setContentTouched(true);
    setError(null);
    setContent((prev) => upsertFrontmatterScalar(prev, key, value));
  };

  const handleApplyStandardTemplate = (standard: FrontmatterStandard) => {
    if (isReadOnly) return;
    setContent(buildStandardFrontmatterTemplate('agent', standard, name, tags));
    setContentTouched(true);
    setActiveSpecTab(standard);
    setValidationTarget(standard);
    setError(null);
  };

  const handleAddTag = (rawInput?: string) => {
    const raw = (rawInput ?? tagDraft).trim();
    if (!raw) return;
    const parts = raw
      .split(',')
      .map((part) => normalizeTag(part))
      .filter(Boolean);
    if (parts.length === 0) {
      setTagDraft('');
      return;
    }
    const nextTags = normalizeTags([...tags, ...parts]);
    setTags(nextTags);
    setTagDraft('');
    setContent((prev) => upsertFrontmatterTags(prev, nextTags));
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const nextTags = tags.filter((t) => t !== tagToRemove);
    setTags(nextTags);
    setContent((prev) => upsertFrontmatterTags(prev, nextTags));
  };

  const handleSave = useCallback(async () => {
    if (isReadOnly || isSaving) return;
    const trimmedName = name.trim();
    const trimmedContent = content.trim();

    if (!trimmedName) {
      setError('Please enter an AI Agent name.');
      return;
    }
    if (!trimmedContent) {
      setError('Agent prompt markdown cannot be empty.');
      return;
    }

    const effectiveTags = mergePendingTagDraft(tags, tagDraft);
    const effectiveContent =
      effectiveTags.join(',') !== tags.join(',')
        ? upsertFrontmatterTags(trimmedContent, effectiveTags).trim()
        : trimmedContent;

    const check = validateDefinitionFrontmatter('agent', effectiveContent);
    if (validationTarget === 'either') {
      if (!check.opencode.valid && !check.githubClaude.valid) {
        const firstErr = check.opencode.errors[0] || check.githubClaude.errors[0];
        setError(`OpenCode / GitHub-Claude (${firstErr.field}): ${firstErr.message}`);
        setActiveSpecTab(check.opencode.errors.length > 0 ? 'opencode' : 'github-claude');
        return;
      }
    } else {
      const checkOpenCode = validationTarget === 'both' || validationTarget === 'opencode';
      const checkClaude = validationTarget === 'both' || validationTarget === 'github-claude';
      const blockingErrors = [
        ...(checkOpenCode
          ? check.opencode.errors.map((err) => `OpenCode (${err.field}): ${err.message}`)
          : []),
        ...(checkClaude
          ? check.githubClaude.errors.map(
              (err) => `GitHub/Claude (${err.field}): ${err.message}`,
            )
          : []),
      ];
      if (blockingErrors.length > 0) {
        setError(blockingErrors[0]);
        if (checkOpenCode && check.opencode.errors.length > 0) {
          setActiveSpecTab('opencode');
        } else if (checkClaude && check.githubClaude.errors.length > 0) {
          setActiveSpecTab('github-claude');
        }
        return;
      }
    }

    const effectiveFilename = normalizeFilename(filename.trim() || trimmedName);
    const parsed = parseMarkdownDefinition(
      effectiveFilename,
      effectiveContent,
      'agent',
      initialDefinition?.id ||
        `agent-${effectiveFilename.replace(/\.md$/, '')}-${Math.random().toString(36).slice(2, 6)}`,
      'agent',
    );

    const finalDef: MarkdownDefinition = {
      ...parsed,
      kind: 'agent',
      name: trimmedName,
      filename: effectiveFilename,
      tags: normalizeTags(effectiveTags.length > 0 ? effectiveTags : parsed.tags),
      content: `${effectiveContent}\n`,
    };

    setIsSaving(true);
    setError(null);
    try {
      const ok = await onSave(finalDef, isNew);
      if (ok) {
        setTags(finalDef.tags);
        setTagDraft('');
        setFilename(finalDef.filename);
        setContent(finalDef.content);
        setSavedSnapshot({
          name: finalDef.name,
          filename: finalDef.filename,
          content: finalDef.content,
          tagsKey: finalDef.tags.join(','),
        });
      }
    } finally {
      setIsSaving(false);
    }
  }, [
    isReadOnly,
    isSaving,
    name,
    content,
    tags,
    tagDraft,
    validationTarget,
    filename,
    initialDefinition?.id,
    isNew,
    onSave,
  ]);

  const exportPath = `${getExportFolder('agent')}/${normalizeFilename(
    filename.trim() || name.trim() || 'agent',
  )}`;

  return (
    <DefinitionEditorShell
      kind="agent"
      kindTitle="AI Agent"
      title={name}
      exportPath={exportPath}
      isNew={isNew}
      isDirty={isDirty}
      isReadOnly={isReadOnly}
      isSaving={isSaving}
      isActive={isActive}
      readOnlyReason={readOnlyReason}
      error={error}
      markdownMode={markdownMode}
      onChangeMarkdownMode={setMarkdownMode}
      content={content}
      markdownLabel="Agent System Prompt & Frontmatter (Markdown)"
      onChangeContent={handleMarkdownChange}
      onSave={() => void handleSave()}
      onClose={onClose}
      onDelete={
        !isNew && !isReadOnly && onDelete && initialDefinition
          ? () => onDelete(initialDefinition.id)
          : undefined
      }
      sidebarContent={
        <>
          {/* Agent Identity */}
          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Agent Identity
            </h2>
            <div>
              <label
                htmlFor="agent-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Display Name
              </label>
              <input
                id="agent-name-input"
                type="text"
                readOnly={isReadOnly}
                value={name}
                onChange={(e) => {
                  if (isReadOnly) return;
                  const next = e.target.value;
                  setName(next);
                  setError(null);
                  if (isNew) {
                    setFilename(next.trim() ? normalizeFilename(next) : '');
                    if (!contentTouched) {
                      setContent(makeInitialContent(next, tags));
                    }
                  }
                }}
                placeholder="e.g. Security Code Reviewer"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="agent-slug-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Frontmatter ID
                </label>
                <input
                  id="agent-slug-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={agentFields.name}
                  onChange={(e) =>
                    handleFrontmatterScalarChange('name', e.target.value)
                  }
                  placeholder={slugify(name || 'code-reviewer')}
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>

              <div>
                <label
                  htmlFor="agent-filename-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Filename (.md)
                </label>
                <input
                  id="agent-filename-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={filename}
                  onChange={(e) => {
                    if (!isReadOnly) setFilename(e.target.value);
                  }}
                  placeholder="code-reviewer.md"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>
            </div>
          </section>

          {/* Runtime & Delegation Frontmatter Controls */}
          <section
            data-testid="agent-runtime-config"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Runtime &amp; Delegation
            </h2>

            <div>
              <label
                htmlFor="agent-description-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Delegation Description
              </label>
              <textarea
                id="agent-description-input"
                rows={2}
                readOnly={isReadOnly}
                value={agentFields.description}
                onChange={(e) => handleFrontmatterScalarChange('description', e.target.value)}
                placeholder="Explain when the orchestrator should delegate to this agent."
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50 resize-none"
              />
            </div>

            <div className="grid grid-cols-[1fr_84px] gap-2.5">
              <div>
                <label
                  htmlFor="agent-model-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Model
                </label>
                <input
                  id="agent-model-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={agentFields.model}
                  onChange={(e) => handleFrontmatterScalarChange('model', e.target.value)}
                  placeholder="anthropic/claude-sonnet-4-5"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>

              <div>
                <label
                  htmlFor="agent-temperature-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Temp
                </label>
                <input
                  id="agent-temperature-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={agentFields.temperature}
                  onChange={(e) => handleFrontmatterScalarChange('temperature', e.target.value)}
                  placeholder="0.2"
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="agent-mode-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  OpenCode Mode
                </label>
                <select
                  id="agent-mode-select"
                  disabled={isReadOnly}
                  value={agentFields.mode}
                  onChange={(e) => handleFrontmatterScalarChange('mode', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 dark:disabled:bg-slate-900/50"
                >
                  <option value="">Not set</option>
                  <option value="subagent">subagent</option>
                  <option value="primary">primary</option>
                  <option value="all">all</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="agent-permission-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Permission Mode
                </label>
                <select
                  id="agent-permission-select"
                  disabled={isReadOnly}
                  value={agentFields.permissionMode}
                  onChange={(e) =>
                    handleFrontmatterScalarChange('permissionMode', e.target.value)
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 dark:disabled:bg-slate-900/50"
                >
                  <option value="">Not set</option>
                  <option value="default">default</option>
                  <option value="acceptEdits">acceptEdits</option>
                  <option value="plan">plan</option>
                  <option value="dontAsk">dontAsk</option>
                  <option value="bypassPermissions">bypassPermissions</option>
                </select>
              </div>
            </div>

            {/* Declared tools overview */}
            {agentFields.toolsSummary.length > 0 && (
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <Wrench className="w-3 h-3" aria-hidden="true" />
                  Declared Tools ({agentFields.toolsSummary.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {agentFields.toolsSummary.map((entry) => (
                    <code
                      key={entry}
                      className="px-1.5 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    >
                      {entry}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Frontmatter Validation */}
          <FrontmatterValidationSection
            kind="agent"
            validationReport={validationReport}
            validationTarget={validationTarget}
            activeSpecTab={activeSpecTab}
            isReadOnly={isReadOnly}
            onChangeValidationTarget={(target) => {
              setValidationTarget(target);
              setError(null);
            }}
            onChangeActiveSpecTab={setActiveSpecTab}
            onApplyStandardTemplate={handleApplyStandardTemplate}
          />

          {/* Tags */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <TagListEditor
              tags={tags}
              tagDraft={tagDraft}
              isReadOnly={isReadOnly}
              idPrefix="agent"
              onChangeTagDraft={setTagDraft}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
            />
          </section>

          {/* Active Workflow Assignment */}
          {!isNew && (
            <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Workflow Assignment
              </h2>
              {isGloballyAssigned && (
                <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md">
                  <Globe className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
                  Assigned globally to active workflow
                </div>
              )}
              {assignedStations.length > 0 ? (
                <ul className="space-y-1">
                  {assignedStations.map((st) => (
                    <li key={st.id}>
                      <button
                        type="button"
                        onClick={() => onJumpToCanvasStation(st.id)}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                      >
                        <span className="truncate font-medium">{st.label}</span>
                        <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : !isGloballyAssigned ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Not assigned to any station in the active workflow.
                </p>
              ) : null}
            </section>
          )}
        </>
      }
    />
  );
}
