import { useCallback, useEffect, useState } from 'react';
import type { MarkdownDefinition } from '../../types/pipeline';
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

function buildStarterPolicyMarkdown(name: string, tags: string[] = []): string {
  const title = name.trim() || 'New Workflow Policy';
  const tagLine = tags.length > 0 ? `\ntags: [${tags.join(', ')}]` : '';
  return `---
name: ${title}
type: workflow
description: High-level workflow policy attached to the pipeline.${tagLine}
---

# Workflow Policy: ${title}

Describe global handoff conventions, escalation rules, or quality gates that apply across the pipeline.
`;
}

interface PolicyEditorTabProps {
  initialDefinition: MarkdownDefinition | null;
  initialMarkdownView?: 'source' | 'preview';
  isActive: boolean;
  isReadOnly: boolean;
  readOnlyReason?: string;
  onSave: (def: MarkdownDefinition, isNew: boolean) => Promise<boolean>;
  onDelete?: (defId: string) => void;
  onClose: () => void;
  onTabMetaChange: (patch: { title?: string; isDirty?: boolean }) => void;
}

export function PolicyEditorTab({
  initialDefinition,
  initialMarkdownView,
  isActive,
  isReadOnly,
  readOnlyReason,
  onSave,
  onDelete,
  onClose,
  onTabMetaChange,
}: PolicyEditorTabProps) {
  const isNew = !initialDefinition;
  const [name, setName] = useState(initialDefinition?.name || '');
  const [filename, setFilename] = useState(initialDefinition?.filename || '');
  const [tags, setTags] = useState<string[]>(initialDefinition?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [mandatory, setMandatory] = useState(initialDefinition?.mandatory === true);
  const [content, setContent] = useState(
    initialDefinition?.content || buildStarterPolicyMarkdown(''),
  );
  const [contentTouched, setContentTouched] = useState(!isNew);
  const [markdownMode, setMarkdownMode] = useState<EditorMarkdownMode>(
    initialMarkdownView || 'source',
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState(() => ({
    name: initialDefinition?.name || '',
    filename: initialDefinition?.filename || '',
    tagsKey: (initialDefinition?.tags || []).join(','),
    mandatory: initialDefinition?.mandatory === true,
    content: initialDefinition?.content || buildStarterPolicyMarkdown(''),
  }));

  const isDirty = !isReadOnly && (
    name !== savedSnapshot.name ||
    filename !== savedSnapshot.filename ||
    tags.join(',') !== savedSnapshot.tagsKey ||
    tagDraft.trim() !== '' ||
    mandatory !== savedSnapshot.mandatory ||
    content !== savedSnapshot.content
  );

  useEffect(() => {
    onTabMetaChange({
      title: name.trim() || (isNew ? 'New Workflow Policy' : initialDefinition?.name || 'Workflow Policy'),
      isDirty,
    });
  }, [name, isNew, initialDefinition?.name, isDirty, onTabMetaChange]);

  const handleMarkdownChange = (nextContent: string) => {
    setContent(nextContent);
    setContentTouched(true);
    setError(null);
    const parsed = parseFrontmatter(nextContent);
    if (parsed.hasFrontmatter) setTags(extractTagsFromMeta(parsed.meta));
  };

  const handleAddTag = (rawInput?: string) => {
    const parts = (rawInput ?? tagDraft).split(',').map(normalizeTag).filter(Boolean);
    if (parts.length > 0) {
      const nextTags = normalizeTags([...tags, ...parts]);
      setTags(nextTags);
      setContent((prev) => upsertFrontmatterTags(prev, nextTags));
      setContentTouched(true);
    }
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const nextTags = tags.filter((tag) => tag !== tagToRemove);
    setTags(nextTags);
    setContent((prev) => upsertFrontmatterTags(prev, nextTags));
    setContentTouched(true);
  };

  const handleSave = useCallback(async () => {
    if (isReadOnly || isSaving) return;
    const trimmedName = name.trim();
    const trimmedContent = content.trim();
    if (!trimmedName) {
      setError('Please enter a workflow policy name.');
      return;
    }
    if (!trimmedContent) {
      setError('Workflow policy markdown cannot be empty.');
      return;
    }

    const effectiveTags = mergePendingTagDraft(tags, tagDraft);
    const effectiveContent = effectiveTags.join(',') !== tags.join(',')
      ? upsertFrontmatterTags(trimmedContent, effectiveTags).trim()
      : trimmedContent;
    const effectiveFilename = normalizeFilename(filename.trim() || trimmedName);
    const parsed = parseMarkdownDefinition(
      effectiveFilename,
      effectiveContent,
      'workflow',
      initialDefinition?.id ||
        `workflow-${effectiveFilename.replace(/\.md$/, '')}-${Math.random().toString(36).slice(2, 6)}`,
      'workflow',
    );
    const finalDef: MarkdownDefinition = {
      ...parsed,
      kind: 'workflow',
      name: trimmedName,
      filename: effectiveFilename,
      tags: normalizeTags(effectiveTags.length > 0 ? effectiveTags : parsed.tags),
      content: `${effectiveContent}\n`,
      mandatory,
    };

    setIsSaving(true);
    setError(null);
    try {
      if (await onSave(finalDef, isNew)) {
        setTags(finalDef.tags);
        setTagDraft('');
        setFilename(finalDef.filename);
        setContent(finalDef.content);
        setSavedSnapshot({
          name: finalDef.name,
          filename: finalDef.filename,
          tagsKey: finalDef.tags.join(','),
          mandatory,
          content: finalDef.content,
        });
      }
    } finally {
      setIsSaving(false);
    }
  }, [isReadOnly, isSaving, name, content, tags, tagDraft, filename, initialDefinition?.id, mandatory, isNew, onSave]);

  const exportPath = `${getExportFolder('workflow')}/${normalizeFilename(
    filename.trim() || name.trim() || 'workflow',
  )}`;

  return (
    <DefinitionEditorShell
      kind="workflow"
      kindTitle="Workflow Policy"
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
      markdownLabel="Workflow Policy (Markdown)"
      onChangeContent={handleMarkdownChange}
      onSave={() => void handleSave()}
      onClose={onClose}
      onDelete={!isNew && !isReadOnly && onDelete && initialDefinition
        ? () => onDelete(initialDefinition.id)
        : undefined}
      sidebarContent={
        <>
          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Policy Identity
            </h2>
            <div>
              <label htmlFor="policy-name-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Policy Name
              </label>
              <input
                id="policy-name-input"
                type="text"
                readOnly={isReadOnly}
                value={name}
                onChange={(event) => {
                  if (isReadOnly) return;
                  const next = event.target.value;
                  setName(next);
                  setError(null);
                  if (isNew) {
                    setFilename(next.trim() ? normalizeFilename(next) : '');
                    if (!contentTouched) setContent(buildStarterPolicyMarkdown(next, tags));
                  }
                }}
                placeholder="e.g. Security Review"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>
            <div>
              <label htmlFor="policy-filename-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Filename (.md)
              </label>
              <input
                id="policy-filename-input"
                type="text"
                readOnly={isReadOnly}
                value={filename}
                onChange={(event) => {
                  if (!isReadOnly) setFilename(event.target.value);
                }}
                placeholder="security-review.md"
                className="w-full px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={mandatory}
                disabled={isReadOnly}
                onChange={(event) => setMandatory(event.target.checked)}
              />
              Mandatory: automatically assign this policy to workflows
            </label>
          </section>
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <TagListEditor
              tags={tags}
              tagDraft={tagDraft}
              isReadOnly={isReadOnly}
              idPrefix="policy"
              onChangeTagDraft={setTagDraft}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
            />
          </section>
        </>
      }
    />
  );
}
