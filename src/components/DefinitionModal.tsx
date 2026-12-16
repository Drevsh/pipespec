import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  SkillAttachedFile,
  WorkflowHarness,
} from '../types/pipeline';
import { hasNativeFileDrag, readLibraryFileDrag } from '../utils/droppedBinaryFiles';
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
} from '../utils/markdownParser';
import {
  buildStandardFrontmatterTemplate,
  validateDefinitionFrontmatter,
  type FrontmatterStandard,
} from '../utils/frontmatterValidator';
import {
  getSkillAttachedFiles,
  MAX_SKILL_ATTACHED_FILES,
  sanitizeSkillAttachedFiles,
  sanitizeSkillRelativePath,
  uploadSkillAttachmentsBatch,
} from '../utils/skillAttachments';
import { getTagColors } from '../utils/tagColors';
import { MarkdownPreview } from './MarkdownPreview';
import { DefinitionPreviewModal } from '../features/library/DefinitionPreviewModal';
import { SkillAttachmentsPanel } from '../features/library/SkillAttachmentsPanel';

interface DefinitionModalProps {
  initialDefinition: MarkdownDefinition | null;
  defaultKind: DefinitionKind;
  initialMarkdownView?: 'source' | 'preview';
  previewOnly?: boolean;
  workflowHarness?: WorkflowHarness;
  binaryFiles?: BinaryFileAsset[];
  onUploadBinaryFileForSkill?: (file: File) => Promise<BinaryFileAsset | null>;
  readOnly?: boolean;
  readOnlyReason?: string;
  onSave: (def: MarkdownDefinition, isNew: boolean) => void;
  onDelete?: (defId: string) => void;
  onOpenInEditor?: () => void;
  onClose: () => void;
}

type ValidationTarget = 'either' | 'both' | 'opencode' | 'github-claude';

const KIND_DISPLAY: Record<DefinitionKind, string> = {
  station: 'Station',
  agent: 'AI Agent',
  skill: 'Skill',
  workflow: 'Workflow Policy',
};

function buildStarterMarkdown(kind: DefinitionKind, name: string, tags: string[] = []): string {
  const title = name.trim() || `New ${KIND_DISPLAY[kind]}`;
  const tagLine = tags.length > 0 ? `\ntags: [${tags.join(', ')}]` : '';

  if (kind === 'station') {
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
  if (kind === 'agent') {
    const slug = slugify(name || 'new-agent');
    return `---
name: ${slug}
description: Define the AI agent persona, delegation criteria, and operating boundaries.${tagLine}
---

# Agent: ${title}

## Role
Describe the specialized role this AI agent performs.

## Operating Rules
- Stay within the station scope and declared artifacts.
- Document assumptions clearly.
`;
  }
  if (kind === 'skill') {
    const slug = slugify(name || 'new-skill');
    return `---
name: ${slug}
description: Reusable skill checklist or procedure explaining when AI agents should apply this capability.${tagLine}
---

# Skill: ${title}

## Checklist
1. Apply this capability consistently to all relevant artifacts.
2. Validate outputs before completing the step.
`;
  }
  return `---
name: ${title}
type: workflow
description: High-level workflow policy attached to the pipeline.${tagLine}
---

# Workflow Policy: ${title}

Describe global handoff conventions, escalation rules, or quality gates that apply across the pipeline.
`;
}

export function DefinitionModal({
  initialDefinition,
  defaultKind,
  initialMarkdownView = 'source',
  previewOnly = false,
  workflowHarness = 'opencode',
  binaryFiles = [],
  onUploadBinaryFileForSkill,
  readOnly = false,
  readOnlyReason,
  onSave,
  onDelete,
  onOpenInEditor,
  onClose,
}: DefinitionModalProps) {
  const isNew = !initialDefinition;
  const isPreviewOnly = !isNew && previewOnly;
  const isReadOnly = !isNew && (readOnly || previewOnly);
  const kind: DefinitionKind = initialDefinition?.kind || defaultKind;
  const supportsSpecValidation = kind === 'skill' || kind === 'agent';

  const makeInitialContent = (targetName: string, targetTags: string[]) => {
    if (kind === 'skill' || kind === 'agent') {
      return buildStandardFrontmatterTemplate(kind, workflowHarness, targetName, targetTags);
    }
    return buildStarterMarkdown(kind, targetName, targetTags);
  };

  const [name, setName] = useState(initialDefinition?.name || '');
  const [filename, setFilename] = useState(initialDefinition?.filename || '');
  const [tags, setTags] = useState<string[]>(initialDefinition?.tags || []);
  const [mandatory, setMandatory] = useState(initialDefinition?.mandatory === true);
  const [tagDraft, setTagDraft] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<SkillAttachedFile[]>(() =>
    kind === 'skill' && initialDefinition ? getSkillAttachedFiles(initialDefinition) : [],
  );
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isAttachmentDragOver, setIsAttachmentDragOver] = useState(false);
  const [content, setContent] = useState(
    initialDefinition?.content || makeInitialContent('', []),
  );
  const [contentTouched, setContentTouched] = useState(!isNew);
  const [markdownView, setMarkdownView] = useState<'source' | 'preview'>(
    isNew ? 'source' : initialMarkdownView,
  );
  const [validationTarget, setValidationTarget] = useState<ValidationTarget>(
    isNew && supportsSpecValidation ? workflowHarness : 'either',
  );
  const [activeSpecTab, setActiveSpecTab] = useState<FrontmatterStandard>(workflowHarness);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isPreviewOnly) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !uploadingAttachment) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOnly, uploadingAttachment, onClose]);

  const binaryFileById = useMemo(
    () => new Map(binaryFiles.map((file) => [file.id, file])),
    [binaryFiles],
  );

  const availableBinaryFilesToAttach = useMemo(() => {
    const attachedIds = new Set(attachedFiles.map((entry) => entry.binaryFileId));
    return binaryFiles.filter((file) => !attachedIds.has(file.id));
  }, [binaryFiles, attachedFiles]);

  const validationReport = useMemo(
    () => validateDefinitionFrontmatter(kind, content),
    [kind, content],
  );

  const handleAttachExistingFile = (binaryFileId: string) => {
    if (!binaryFileId || isReadOnly) return;
    setAttachmentError(null);
    if (attachedFiles.some((entry) => entry.binaryFileId === binaryFileId)) return;
    if (attachedFiles.length >= MAX_SKILL_ATTACHED_FILES) {
      setAttachmentError(`A skill can have at most ${MAX_SKILL_ATTACHED_FILES} attached files.`);
      return;
    }
    const asset = binaryFileById.get(binaryFileId);
    const defaultRelPath = asset ? sanitizeSkillRelativePath(asset.filename) ?? undefined : undefined;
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
    if (kind !== 'skill' || isReadOnly || !isDroppableAttachmentPayload(e.dataTransfer)) return;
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
    if (kind !== 'skill' || isReadOnly || !isDroppableAttachmentPayload(e.dataTransfer)) return;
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

  const handleApplyStandardTemplate = (standard: FrontmatterStandard) => {
    if (kind !== 'skill' && kind !== 'agent') return;
    setContent(buildStandardFrontmatterTemplate(kind, standard, name, tags));
    setContentTouched(true);
    setActiveSpecTab(standard);
    setValidationTarget(standard);
    setError(null);
  };

  const handleMarkdownChange = (nextContent: string) => {
    setContent(nextContent);
    setContentTouched(true);
    setError(null);
    const parsed = parseFrontmatter(nextContent);
    if (parsed.hasFrontmatter) {
      const parsedTags = extractTagsFromMeta(parsed.meta);
      setTags(parsedTags);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const trimmedName = name.trim();
    const trimmedContent = content.trim();

    if (!trimmedName) {
      setError('Please enter a definition name.');
      return;
    }
    if (!trimmedContent) {
      setError('Markdown content cannot be empty.');
      return;
    }

    let effectiveTags = tags;
    let effectiveContent = trimmedContent;
    if (tagDraft.trim()) {
      const extra = tagDraft
        .split(',')
        .map((t) => normalizeTag(t))
        .filter(Boolean);
      if (extra.length > 0) {
        effectiveTags = normalizeTags([...tags, ...extra]);
        effectiveContent = upsertFrontmatterTags(trimmedContent, effectiveTags).trim();
      }
    }

    if (supportsSpecValidation) {
      const check = validateDefinitionFrontmatter(kind, effectiveContent);
      if (validationTarget === 'either') {
        if (!check.opencode.valid && !check.githubClaude.valid) {
          const firstErr = check.opencode.errors[0] || check.githubClaude.errors[0];
          setError(
            `OpenCode / GitHub-Claude (${firstErr.field}): ${firstErr.message}`,
          );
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
            ? check.githubClaude.errors.map((err) => `GitHub/Claude (${err.field}): ${err.message}`)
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
    }

    let sanitizedSkillAttachments: SkillAttachedFile[] = [];
    if (kind === 'skill') {
      for (const entry of attachedFiles) {
        const trimmedRel = (entry.relativePath || '').trim();
        if (trimmedRel && !sanitizeSkillRelativePath(trimmedRel)) {
          setError(
            `Invalid attached file path "${trimmedRel}". Use a relative path without ".." or leading slashes.`,
          );
          return;
        }
      }
      sanitizedSkillAttachments = sanitizeSkillAttachedFiles(attachedFiles);
    }

    const effectiveFilename = normalizeFilename(filename.trim() || trimmedName);
    const parsed = parseMarkdownDefinition(
      effectiveFilename,
      effectiveContent,
      kind,
      initialDefinition?.id ||
        `${kind}-${effectiveFilename.replace(/\.md$/, '')}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
    );

    const finalDef: MarkdownDefinition = {
      ...parsed,
      kind,
      name: trimmedName,
      filename: effectiveFilename,
      tags: normalizeTags(effectiveTags.length > 0 ? effectiveTags : parsed.tags),
      content: effectiveContent + '\n',
      ...(kind === 'workflow' ? { mandatory } : {}),
      ...(kind === 'skill' && sanitizedSkillAttachments.length > 0
        ? { attachedFiles: sanitizedSkillAttachments }
        : {}),
    };

    onSave(finalDef, isNew);
  };

  const activeSpecResult =
    activeSpecTab === 'opencode' ? validationReport.opencode : validationReport.githubClaude;

  if (isPreviewOnly && initialDefinition) {
    return (
      <DefinitionPreviewModal
        definition={initialDefinition}
        kindDisplay={KIND_DISPLAY[kind]}
        binaryFileById={binaryFileById}
        onOpenInEditor={onOpenInEditor}
        onClose={onClose}
      />
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="def-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
        onDragOver={handleAttachmentDragOver}
        onDragLeave={handleAttachmentDragLeave}
        onDrop={handleAttachmentDrop}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="def-modal-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {isNew
                ? `New ${KIND_DISPLAY[kind]}`
                : isReadOnly
                  ? `${KIND_DISPLAY[kind]}: ${initialDefinition.name}`
                  : `Edit ${KIND_DISPLAY[kind]}: ${initialDefinition.name}`}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Inferred type: {KIND_DISPLAY[kind]} · {getExportFolder(kind)}/
              {normalizeFilename(filename.trim() || name.trim() || kind)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close definition modal"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {kind === 'workflow' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={mandatory} disabled={isReadOnly} onChange={(event) => setMandatory(event.target.checked)} />
              Mandatory: automatically assign this policy to workflows
            </label>
          )}
          {isReadOnly && (
            <div
              data-testid="definition-readonly-banner"
              className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              {readOnlyReason || 'Read-only — sign in to edit your own items.'}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-md"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="def-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                {KIND_DISPLAY[kind]} Name
              </label>
              <input
                id="def-name-input"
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
                placeholder={
                  kind === 'skill'
                    ? 'e.g. OWASP Security Audit'
                    : kind === 'agent'
                      ? 'e.g. Code Reviewer'
                      : 'e.g. Security Audit'
                }
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
              />
            </div>

            <div>
              <label
                htmlFor="def-filename-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Filename (.md)
              </label>
              <input
                id="def-filename-input"
                type="text"
                readOnly={isReadOnly}
                value={filename}
                onChange={(e) => {
                  if (!isReadOnly) setFilename(e.target.value);
                }}
                placeholder={`${kind === 'skill' ? 'owasp-audit' : 'definition'}.md`}
                className="w-full px-3 py-2 font-mono text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
              />
            </div>
          </div>

          {/* Colored Tags input */}
          <div>
            <label
              htmlFor="def-tags-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Search Tags
            </label>
            {!isReadOnly && (
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="def-tags-input"
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Type tag and press Enter (e.g. security, testing, backend)"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleAddTag()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add Tag
                </button>
              </div>
            )}
            {tags.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tags.map((tag) => {
                  const palette = getTagColors(tag);
                  return (
                    <span
                      key={tag}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[11px] border rounded ${palette.inline}`}
                    >
                      #{tag}
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          aria-label={`Remove tag ${tag}`}
                          className="opacity-70 hover:opacity-100"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : isReadOnly ? (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">No tags assigned.</p>
            ) : null}
          </div>

          {/* Skill Attached Binary Files */}
          {kind === 'skill' && (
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
          )}

          {/* OpenCode & GitHub / Claude Frontmatter Validation Panel (Skills & Agents) */}
          {supportsSpecValidation && (
            <div
              data-testid="frontmatter-validation-panel"
              className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/70 dark:bg-slate-800/50 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Frontmatter Validation
                  </span>
                  <select
                    aria-label="Validation standard enforcement"
                    value={validationTarget}
                    onChange={(e) => {
                      setValidationTarget(e.target.value as ValidationTarget);
                      setError(null);
                    }}
                    className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                  >
                    <option value="either">Require OpenCode or GitHub/Claude</option>
                    <option value="both">Require both OpenCode + GitHub/Claude</option>
                    <option value="opencode">Require OpenCode only</option>
                    <option value="github-claude">Require GitHub / Claude only</option>
                  </select>
                </div>

                {/* Spec status switcher */}
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-900 rounded">
                  {(['opencode', 'github-claude'] as const).map((std) => {
                    const res =
                      std === 'opencode'
                        ? validationReport.opencode
                        : validationReport.githubClaude;
                    const active = activeSpecTab === std;
                    return (
                      <button
                        key={std}
                        type="button"
                        onClick={() => setActiveSpecTab(std)}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {res.valid ? (
                          res.warnings.length > 0 ? (
                            <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                          )
                        ) : (
                          <XCircle className="w-3 h-3 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                        )}
                        <span>{res.label}</span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {res.errors.length > 0
                            ? `${res.errors.length} err`
                            : res.warnings.length > 0
                              ? `${res.warnings.length} warn`
                              : 'Valid'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active standard feedback */}
              {activeSpecResult.errors.length === 0 && activeSpecResult.warnings.length === 0 ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Valid {activeSpecResult.label} {kind === 'skill' ? 'SKILL.md' : 'agent'} frontmatter.
                </p>
              ) : (
                <ul className="space-y-1 text-[11px]">
                  {activeSpecResult.errors.map((issue, idx) => (
                    <li
                      key={`err-${idx}`}
                      className="flex items-start gap-1.5 text-red-700 dark:text-red-400"
                    >
                      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <code className="font-mono font-semibold">{issue.field}</code>: {issue.message}
                      </span>
                    </li>
                  ))}
                  {activeSpecResult.warnings.map((issue, idx) => (
                    <li
                      key={`warn-${idx}`}
                      className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <code className="font-mono font-semibold">{issue.field}</code>: {issue.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Markdown Editor */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label
                htmlFor="def-markdown-textarea"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Markdown Content
              </label>
              {!isReadOnly && (
                <div className="flex items-center gap-3">
                  {supportsSpecValidation ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleApplyStandardTemplate('opencode')}
                        className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        OpenCode template
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyStandardTemplate('github-claude')}
                        className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        GitHub / Claude template
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setContent(buildStarterMarkdown(kind, name, tags));
                        setContentTouched(false);
                      }}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Insert starter template
                    </button>
                  )}
                </div>
              )}
            </div>
            <div role="group" aria-label="Markdown display" className="mb-2 flex gap-1">
              <button type="button" aria-pressed={markdownView === 'source'} onClick={() => setMarkdownView('source')} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Source</button>
              <button type="button" aria-pressed={markdownView === 'preview'} onClick={() => setMarkdownView('preview')} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Preview</button>
            </div>
            <textarea
              id="def-markdown-textarea"
              rows={12}
              readOnly={isReadOnly}
              value={content}
              onChange={(e) => {
                if (!isReadOnly) handleMarkdownChange(e.target.value);
              }}
              hidden={markdownView !== 'source'}
              className="w-full p-3 font-mono text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600"
            />
            {markdownView === 'preview' && (
              <div className="max-h-96 overflow-auto rounded-md border border-slate-200 p-3 dark:border-slate-700">
                <MarkdownPreview markdown={content} />
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              {!isNew && !isReadOnly && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(initialDefinition.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete {KIND_DISPLAY[kind]}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors"
              >
                {isReadOnly ? 'Close' : 'Cancel'}
              </button>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors"
                >
                  {isNew ? `Save ${KIND_DISPLAY[kind]}` : `Update ${KIND_DISPLAY[kind]}`}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
