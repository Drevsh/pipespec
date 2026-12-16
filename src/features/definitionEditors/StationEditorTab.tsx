import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ExternalLink, Plus, X } from 'lucide-react';
import type { CanvasStation, MarkdownDefinition } from '../../types/pipeline';
import {
  extractTagsFromMeta,
  getExportFolder,
  normalizeFilename,
  normalizeTag,
  normalizeTags,
  parseFrontmatter,
  parseMarkdownDefinition,
  upsertFrontmatterTags,
} from '../../utils/markdownParser';
import {
  DefinitionEditorShell,
  mergePendingTagDraft,
  TagListEditor,
  type EditorMarkdownMode,
} from './EditorSharedControls';
import {
  extractStationFrontmatterFields,
  upsertFrontmatterList,
  upsertFrontmatterScalar,
} from './frontmatterSync';

function buildStarterStationMarkdown(name: string, tags: string[] = []): string {
  const title = name.trim() || 'New Station';
  const tagLine = tags.length > 0 ? `\ntags: [${tags.join(', ')}]` : '';
  return `---
name: ${title}
type: station
description: Describe what this pipeline station accomplishes.${tagLine}
inputs:
  - upstream-artifact.md
outputs:
  - output-artifact.md
---

# ${title}

## Objective
State the primary goal for this station.

## Procedure
1. Review upstream inputs.
2. Produce the declared outputs.
3. Verify exit criteria before handing off.
`;
}

export interface StationEditorTabProps {
  tabId: string;
  initialDefinition: MarkdownDefinition | null;
  initialMarkdownView?: 'source' | 'preview';
  isActive: boolean;
  isReadOnly: boolean;
  readOnlyReason?: string;
  canvasStations: CanvasStation[];
  onSave: (def: MarkdownDefinition, isNew: boolean) => Promise<boolean>;
  onDelete?: (defId: string) => void;
  onClose: () => void;
  onTabMetaChange: (patch: { title?: string; isDirty?: boolean }) => void;
  onJumpToCanvasStation: (stationId: string) => void;
}

export function StationEditorTab({
  initialDefinition,
  initialMarkdownView,
  isActive,
  isReadOnly,
  readOnlyReason,
  canvasStations,
  onSave,
  onDelete,
  onClose,
  onTabMetaChange,
  onJumpToCanvasStation,
}: StationEditorTabProps) {
  const isNew = !initialDefinition;

  const [name, setName] = useState(initialDefinition?.name || '');
  const [filename, setFilename] = useState(initialDefinition?.filename || '');
  const [tags, setTags] = useState<string[]>(initialDefinition?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [content, setContent] = useState(
    initialDefinition?.content || buildStarterStationMarkdown('', []),
  );
  const [contentTouched, setContentTouched] = useState(!isNew);
  const [inputDraft, setInputDraft] = useState('');
  const [outputDraft, setOutputDraft] = useState('');
  const [markdownMode, setMarkdownMode] = useState<EditorMarkdownMode>(
    initialMarkdownView || 'split',
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [savedSnapshot, setSavedSnapshot] = useState(() => ({
    name: initialDefinition?.name || '',
    filename: initialDefinition?.filename || '',
    content: initialDefinition?.content || buildStarterStationMarkdown('', []),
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
      title: name.trim() || (isNew ? 'New Station' : initialDefinition?.name || 'Station'),
      isDirty,
    });
  }, [name, isNew, initialDefinition?.name, isDirty, onTabMetaChange]);

  const frontmatterFields = useMemo(
    () => extractStationFrontmatterFields(content),
    [content],
  );

  const referencingStations = useMemo(
    () =>
      initialDefinition
        ? canvasStations.filter((st) => st.definitionId === initialDefinition.id)
        : [],
    [canvasStations, initialDefinition],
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

  const handleDescriptionChange = (nextDescription: string) => {
    if (isReadOnly) return;
    setContentTouched(true);
    setContent((prev) => upsertFrontmatterScalar(prev, 'description', nextDescription));
  };

  const handleAddArtifact = (field: 'inputs' | 'outputs', rawValue: string) => {
    if (isReadOnly) return;
    const parts = rawValue
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const current = field === 'inputs' ? frontmatterFields.inputs : frontmatterFields.outputs;
    const nextList = Array.from(new Set([...current, ...parts]));
    setContentTouched(true);
    setContent((prev) => upsertFrontmatterList(prev, field, nextList));
    if (field === 'inputs') setInputDraft('');
    else setOutputDraft('');
  };

  const handleRemoveArtifact = (field: 'inputs' | 'outputs', value: string) => {
    if (isReadOnly) return;
    const current = field === 'inputs' ? frontmatterFields.inputs : frontmatterFields.outputs;
    const nextList = current.filter((item) => item !== value);
    setContentTouched(true);
    setContent((prev) => upsertFrontmatterList(prev, field, nextList));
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
      setError('Please enter a station name.');
      return;
    }
    if (!trimmedContent) {
      setError('Station playbook markdown cannot be empty.');
      return;
    }

    const effectiveTags = mergePendingTagDraft(tags, tagDraft);
    const effectiveContent =
      effectiveTags.join(',') !== tags.join(',')
        ? upsertFrontmatterTags(trimmedContent, effectiveTags).trim()
        : trimmedContent;

    const effectiveFilename = normalizeFilename(filename.trim() || trimmedName);
    const parsed = parseMarkdownDefinition(
      effectiveFilename,
      effectiveContent,
      'station',
      initialDefinition?.id ||
        `station-${effectiveFilename.replace(/\.md$/, '')}-${Math.random().toString(36).slice(2, 6)}`,
      'station',
    );

    const finalDef: MarkdownDefinition = {
      ...parsed,
      kind: 'station',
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
    filename,
    initialDefinition?.id,
    isNew,
    onSave,
  ]);

  const exportPath = `${getExportFolder('station')}/${normalizeFilename(
    filename.trim() || name.trim() || 'station',
  )}`;

  return (
    <DefinitionEditorShell
      kind="station"
      kindTitle="Station"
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
      markdownLabel="Station Playbook (Markdown)"
      markdownToolbarExtra={
        !isReadOnly ? (
          <button
            type="button"
            onClick={() => {
              setContent(buildStarterStationMarkdown(name, tags));
              setContentTouched(false);
            }}
            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Reset starter playbook
          </button>
        ) : undefined
      }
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
          {/* Identity & File */}
          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Station Identity
            </h2>
            <div>
              <label
                htmlFor="station-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Station Name
              </label>
              <input
                id="station-name-input"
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
                      setContent(buildStarterStationMarkdown(next, tags));
                    }
                  }
                }}
                placeholder="e.g. Architecture Review"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>

            <div>
              <label
                htmlFor="station-filename-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Filename (.md)
              </label>
              <input
                id="station-filename-input"
                type="text"
                readOnly={isReadOnly}
                value={filename}
                onChange={(e) => {
                  if (!isReadOnly) setFilename(e.target.value);
                }}
                placeholder="architecture-review.md"
                className="w-full px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>

            <div>
              <label
                htmlFor="station-description-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Summary Description
              </label>
              <textarea
                id="station-description-input"
                rows={2}
                readOnly={isReadOnly}
                value={frontmatterFields.description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                placeholder="What does this station accomplish?"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50 resize-none"
              />
            </div>
          </section>

          {/* Artifact Contracts (Inputs & Outputs) */}
          <section
            data-testid="station-artifact-contracts"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Artifact Contracts
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Synced with YAML frontmatter for handoff validation across connected stations.
              </p>
            </div>

            {/* Expected Inputs */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="station-input-artifact"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  Expected Inputs
                </label>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {frontmatterFields.inputs.length}
                </span>
              </div>
              {!isReadOnly && (
                <div className="flex items-center gap-1.5">
                  <input
                    id="station-input-artifact"
                    type="text"
                    value={inputDraft}
                    onChange={(e) => setInputDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddArtifact('inputs', inputDraft);
                      }
                    }}
                    placeholder="e.g. requirements.md"
                    className="flex-1 min-w-0 px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddArtifact('inputs', inputDraft)}
                    aria-label="Add input artifact"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    Add
                  </button>
                </div>
              )}
              {frontmatterFields.inputs.length > 0 ? (
                <ul className="space-y-1">
                  {frontmatterFields.inputs.map((item) => (
                    <li
                      key={item}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <span className="truncate">{item}</span>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => handleRemoveArtifact('inputs', item)}
                          aria-label={`Remove input ${item}`}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  No upstream inputs declared.
                </p>
              )}
            </div>

            {/* Produced Outputs */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="station-output-artifact"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Produced Outputs
                </label>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {frontmatterFields.outputs.length}
                </span>
              </div>
              {!isReadOnly && (
                <div className="flex items-center gap-1.5">
                  <input
                    id="station-output-artifact"
                    type="text"
                    value={outputDraft}
                    onChange={(e) => setOutputDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddArtifact('outputs', outputDraft);
                      }
                    }}
                    placeholder="e.g. architecture-adr.md"
                    className="flex-1 min-w-0 px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddArtifact('outputs', outputDraft)}
                    aria-label="Add output artifact"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    Add
                  </button>
                </div>
              )}
              {frontmatterFields.outputs.length > 0 ? (
                <ul className="space-y-1">
                  {frontmatterFields.outputs.map((item) => (
                    <li
                      key={item}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <span className="truncate">{item}</span>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => handleRemoveArtifact('outputs', item)}
                          aria-label={`Remove output ${item}`}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  No downstream outputs declared.
                </p>
              )}
            </div>
          </section>

          {/* Tags */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <TagListEditor
              tags={tags}
              tagDraft={tagDraft}
              isReadOnly={isReadOnly}
              idPrefix="station"
              onChangeTagDraft={setTagDraft}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
            />
          </section>

          {/* Active Workflow Usage */}
          {!isNew && (
            <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Workflow Usage
                </h2>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {referencingStations.length}{' '}
                  {referencingStations.length === 1 ? 'node' : 'nodes'}
                </span>
              </div>
              {referencingStations.length > 0 ? (
                <ul className="space-y-1">
                  {referencingStations.map((st) => (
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
              ) : (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Not currently placed on the active workflow canvas.
                </p>
              )}
            </section>
          )}
        </>
      }
    />
  );
}
