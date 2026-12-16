import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import { SkillAttachmentsPanel } from '../library/SkillAttachmentsPanel';
import type {
  BinaryFileAsset,
  CanvasStation,
  MarkdownDefinition,
  SkillAttachedFile,
  WorkflowHarness,
} from '../../types/pipeline';
import { hasNativeFileDrag, readLibraryFileDrag } from '../../utils/droppedBinaryFiles';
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
  getSkillAttachedFiles,
  MAX_SKILL_ATTACHED_FILES,
  sanitizeSkillAttachedFiles,
  sanitizeSkillRelativePath,
  uploadSkillAttachmentsBatch,
} from '../../utils/skillAttachments';
import {
  DefinitionEditorShell,
  FrontmatterValidationSection,
  mergePendingTagDraft,
  TagListEditor,
  type EditorMarkdownMode,
  type ValidationTarget,
} from './EditorSharedControls';
import {
  extractSkillFrontmatterFields,
  upsertFrontmatterScalar,
} from './frontmatterSync';

export interface SkillEditorTabProps {
  tabId: string;
  initialDefinition: MarkdownDefinition | null;
  initialMarkdownView?: 'source' | 'preview';
  workflowHarness: WorkflowHarness;
  binaryFiles: BinaryFileAsset[];
  onUploadBinaryFileForSkill?: (file: File) => Promise<BinaryFileAsset | null>;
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

function serializeAttachmentsKey(attachments: SkillAttachedFile[]): string {
  return attachments
    .map((entry) => `${entry.binaryFileId}:${entry.relativePath || ''}`)
    .join('|');
}

export function SkillEditorTab({
  initialDefinition,
  initialMarkdownView,
  workflowHarness,
  binaryFiles,
  onUploadBinaryFileForSkill,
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
}: SkillEditorTabProps) {
  const isNew = !initialDefinition;

  const makeInitialContent = (targetName: string, targetTags: string[]) =>
    buildStandardFrontmatterTemplate('skill', workflowHarness, targetName, targetTags);

  const [name, setName] = useState(initialDefinition?.name || '');
  const [filename, setFilename] = useState(initialDefinition?.filename || '');
  const [tags, setTags] = useState<string[]>(initialDefinition?.tags || []);
  const [tagDraft, setTagDraft] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<SkillAttachedFile[]>(() =>
    initialDefinition ? getSkillAttachedFiles(initialDefinition) : [],
  );
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isAttachmentDragOver, setIsAttachmentDragOver] = useState(false);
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
    attachmentsKey: serializeAttachmentsKey(
      initialDefinition ? getSkillAttachedFiles(initialDefinition) : [],
    ),
  }));

  const isDirty =
    !isReadOnly &&
    (name !== savedSnapshot.name ||
      filename !== savedSnapshot.filename ||
      content !== savedSnapshot.content ||
      tags.join(',') !== savedSnapshot.tagsKey ||
      serializeAttachmentsKey(attachedFiles) !== savedSnapshot.attachmentsKey);

  useEffect(() => {
    onTabMetaChange({
      title: name.trim() || (isNew ? 'New Skill' : initialDefinition?.name || 'Skill'),
      isDirty,
    });
  }, [name, isNew, initialDefinition?.name, isDirty, onTabMetaChange]);

  const binaryFileById = useMemo(
    () => new Map(binaryFiles.map((file) => [file.id, file])),
    [binaryFiles],
  );

  const availableBinaryFilesToAttach = useMemo(() => {
    const attachedIds = new Set(attachedFiles.map((entry) => entry.binaryFileId));
    return binaryFiles.filter((file) => !attachedIds.has(file.id));
  }, [binaryFiles, attachedFiles]);

  const validationReport = useMemo(
    () => validateDefinitionFrontmatter('skill', content),
    [content],
  );

  const skillFields = useMemo(
    () => extractSkillFrontmatterFields(content),
    [content],
  );

  const handleAttachExistingFile = (binaryFileId: string) => {
    if (!binaryFileId || isReadOnly) return;
    setAttachmentError(null);
    if (attachedFiles.some((entry) => entry.binaryFileId === binaryFileId)) return;
    if (attachedFiles.length >= MAX_SKILL_ATTACHED_FILES) {
      setAttachmentError(
        `A skill can have at most ${MAX_SKILL_ATTACHED_FILES} attached files.`,
      );
      return;
    }
    const asset = binaryFileById.get(binaryFileId);
    const defaultRelPath = asset
      ? sanitizeSkillRelativePath(asset.filename) ?? undefined
      : undefined;
    setAttachedFiles((prev) => [
      ...prev,
      {
        binaryFileId,
        ...(defaultRelPath ? { relativePath: defaultRelPath } : {}),
      },
    ]);
  };

  const handleRemoveAttachedFile = (binaryFileId: string) => {
    if (isReadOnly) return;
    setAttachmentError(null);
    setAttachedFiles((prev) => prev.filter((entry) => entry.binaryFileId !== binaryFileId));
  };

  const handleAttachmentRelativePathChange = (binaryFileId: string, nextPath: string) => {
    if (isReadOnly) return;
    setAttachmentError(null);
    setAttachedFiles((prev) =>
      prev.map((entry) =>
        entry.binaryFileId === binaryFileId ? { ...entry, relativePath: nextPath } : entry,
      ),
    );
  };

  const handleUploadAttachmentsForSkill = async (incoming: FileList | File[] | null) => {
    if (!incoming || incoming.length === 0 || isReadOnly) return;
    setAttachmentError(null);
    if (!onUploadBinaryFileForSkill) {
      setAttachmentError('Sign in to upload and attach files to this skill.');
      return;
    }
    const files = Array.from(incoming);
    setUploadingAttachment(true);
    try {
      const result = await uploadSkillAttachmentsBatch({
        files,
        existingAttachments: attachedFiles,
        uploadFile: onUploadBinaryFileForSkill,
      });
      if (result.added.length > 0) {
        setAttachedFiles((prev) => {
          const existingIds = new Set(prev.map((entry) => entry.binaryFileId));
          const deduped = result.added.filter((entry) => !existingIds.has(entry.binaryFileId));
          return [...prev, ...deduped];
        });
      }
      if (result.error) {
        setAttachmentError(result.error);
      }
    } finally {
      setUploadingAttachment(false);
    }
  };

  const isDroppableAttachmentPayload = (dt: DataTransfer) =>
    hasNativeFileDrag(dt) ||
    Array.from(dt.types || []).includes('application/x-pipespec-file');

  const handleAttachmentDragOver = (e: React.DragEvent) => {
    if (isReadOnly || !isDroppableAttachmentPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isAttachmentDragOver) setIsAttachmentDragOver(true);
  };

  const handleAttachmentDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsAttachmentDragOver(false);
    }
  };

  const handleAttachmentDrop = (e: React.DragEvent) => {
    if (isReadOnly || !isDroppableAttachmentPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    setIsAttachmentDragOver(false);
    if (uploadingAttachment) return;
    const draggedLibraryFileId = readLibraryFileDrag(e.dataTransfer);
    if (draggedLibraryFileId && binaryFileById.has(draggedLibraryFileId)) {
      handleAttachExistingFile(draggedLibraryFileId);
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadAttachmentsForSkill(e.dataTransfer.files);
    }
  };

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
    setContent(buildStandardFrontmatterTemplate('skill', standard, name, tags));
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
      setError('Please enter a skill name.');
      return;
    }
    if (!trimmedContent) {
      setError('Skill markdown content cannot be empty.');
      return;
    }

    const effectiveTags = mergePendingTagDraft(tags, tagDraft);
    const effectiveContent =
      effectiveTags.join(',') !== tags.join(',')
        ? upsertFrontmatterTags(trimmedContent, effectiveTags).trim()
        : trimmedContent;

    const check = validateDefinitionFrontmatter('skill', effectiveContent);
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

    for (const entry of attachedFiles) {
      const trimmedRel = (entry.relativePath || '').trim();
      if (trimmedRel && !sanitizeSkillRelativePath(trimmedRel)) {
        setError(
          `Invalid attached file path "${trimmedRel}". Use a relative path without ".." or leading slashes.`,
        );
        return;
      }
    }
    const sanitizedSkillAttachments = sanitizeSkillAttachedFiles(attachedFiles);

    const effectiveFilename = normalizeFilename(filename.trim() || trimmedName);
    const parsed = parseMarkdownDefinition(
      effectiveFilename,
      effectiveContent,
      'skill',
      initialDefinition?.id ||
        `skill-${effectiveFilename.replace(/\.md$/, '')}-${Math.random().toString(36).slice(2, 6)}`,
      'skill',
    );

    const finalDef: MarkdownDefinition = {
      ...parsed,
      kind: 'skill',
      name: trimmedName,
      filename: effectiveFilename,
      tags: normalizeTags(effectiveTags.length > 0 ? effectiveTags : parsed.tags),
      content: `${effectiveContent}\n`,
      ...(sanitizedSkillAttachments.length > 0
        ? { attachedFiles: sanitizedSkillAttachments }
        : {}),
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
        setAttachedFiles(sanitizedSkillAttachments);
        setSavedSnapshot({
          name: finalDef.name,
          filename: finalDef.filename,
          content: finalDef.content,
          tagsKey: finalDef.tags.join(','),
          attachmentsKey: serializeAttachmentsKey(sanitizedSkillAttachments),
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
    attachedFiles,
    filename,
    initialDefinition?.id,
    isNew,
    onSave,
  ]);

  const skillSlug = slugify(skillFields.slugName || filename || name || 'skill');
  const exportPath = `${getExportFolder('skill')}/${skillSlug}/SKILL.md`;

  return (
    <DefinitionEditorShell
      kind="skill"
      kindTitle="Skill"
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
      markdownLabel="SKILL.md Instructions & Checklist"
      onChangeContent={handleMarkdownChange}
      onSave={() => void handleSave()}
      onClose={onClose}
      onDelete={
        !isNew && !isReadOnly && onDelete && initialDefinition
          ? () => onDelete(initialDefinition.id)
          : undefined
      }
      onDragOver={handleAttachmentDragOver}
      onDragLeave={handleAttachmentDragLeave}
      onDrop={handleAttachmentDrop}
      sidebarContent={
        <>
          {/* Skill Identity */}
          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Skill Identity
            </h2>
            <div>
              <label
                htmlFor="skill-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Display Name
              </label>
              <input
                id="skill-name-input"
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
                placeholder="e.g. OWASP Security Audit"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="skill-slug-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Skill ID (kebab-case)
                </label>
                <input
                  id="skill-slug-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={skillFields.slugName}
                  onChange={(e) =>
                    handleFrontmatterScalarChange('name', e.target.value)
                  }
                  placeholder={slugify(name || 'owasp-audit')}
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>

              <div>
                <label
                  htmlFor="skill-filename-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Filename (.md)
                </label>
                <input
                  id="skill-filename-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={filename}
                  onChange={(e) => {
                    if (!isReadOnly) setFilename(e.target.value);
                  }}
                  placeholder="owasp-audit.md"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="skill-description-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Trigger Description
              </label>
              <textarea
                id="skill-description-input"
                rows={2}
                readOnly={isReadOnly}
                value={skillFields.description}
                onChange={(e) =>
                  handleFrontmatterScalarChange('description', e.target.value)
                }
                placeholder="Explain what this skill does and when agents should load it."
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50 resize-none"
              />
            </div>

            <div className="grid grid-cols-[1fr_84px] gap-2.5">
              <div>
                <label
                  htmlFor="skill-compatibility-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Compatibility
                </label>
                <input
                  id="skill-compatibility-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={skillFields.compatibility}
                  onChange={(e) =>
                    handleFrontmatterScalarChange('compatibility', e.target.value)
                  }
                  placeholder="opencode"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>

              <div>
                <label
                  htmlFor="skill-license-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  License
                </label>
                <input
                  id="skill-license-input"
                  type="text"
                  readOnly={isReadOnly}
                  value={skillFields.license}
                  onChange={(e) =>
                    handleFrontmatterScalarChange('license', e.target.value)
                  }
                  placeholder="MIT"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/50"
                />
              </div>
            </div>
          </section>

          {/* Attached Files (Drag & Drop + Library Picker) */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <SkillAttachmentsPanel
              attachedFiles={attachedFiles}
              binaryFileById={binaryFileById}
              availableBinaryFilesToAttach={availableBinaryFilesToAttach}
              isReadOnly={isReadOnly}
              canUpload={Boolean(onUploadBinaryFileForSkill)}
              uploadingAttachment={uploadingAttachment}
              attachmentError={attachmentError}
              isAttachmentDragOver={isAttachmentDragOver}
              onDragOver={handleAttachmentDragOver}
              onDragLeave={handleAttachmentDragLeave}
              onDrop={handleAttachmentDrop}
              onUploadFiles={handleUploadAttachmentsForSkill}
              onAttachExisting={handleAttachExistingFile}
              onRemoveAttached={handleRemoveAttachedFile}
              onChangeRelativePath={handleAttachmentRelativePathChange}
            />
          </section>

          {/* Frontmatter Validation */}
          <FrontmatterValidationSection
            kind="skill"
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
              idPrefix="skill"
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
                  <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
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
