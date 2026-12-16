import React, { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  Boxes,
  CheckCircle2,
  Columns2,
  Eye,
  FileCode2,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { MarkdownPreview } from '../../components/MarkdownPreview';
import type {
  DefinitionValidationReport,
  FrontmatterStandard,
} from '../../utils/frontmatterValidator';
import { normalizeTag, normalizeTags } from '../../utils/markdownParser';
import { getTagColors } from '../../utils/tagColors';
import type { EditableDefinitionKind } from './editorTabs';

export type ValidationTarget = 'either' | 'both' | 'opencode' | 'github-claude';
export type EditorMarkdownMode = 'split' | 'source' | 'preview';

export function KindIcon({
  kind,
  className = 'w-4 h-4',
}: {
  kind: EditableDefinitionKind;
  className?: string;
}) {
  if (kind === 'station') {
    return <Boxes className={`${className} text-blue-600 dark:text-blue-400`} aria-hidden="true" />;
  }
  if (kind === 'agent') {
    return <Bot className={`${className} text-violet-600 dark:text-violet-400`} aria-hidden="true" />;
  }
  if (kind === 'workflow') {
    return <ShieldCheck className={`${className} text-amber-600 dark:text-amber-400`} aria-hidden="true" />;
  }
  return <Sparkles className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
}

export function TagListEditor({
  tags,
  tagDraft,
  isReadOnly,
  idPrefix,
  onChangeTagDraft,
  onAddTag,
  onRemoveTag,
}: {
  tags: string[];
  tagDraft: string;
  isReadOnly: boolean;
  idPrefix: string;
  onChangeTagDraft: (value: string) => void;
  onAddTag: (raw?: string) => void;
  onRemoveTag: (tag: string) => void;
}) {
  return (
    <div className="space-y-2">
      <label
        htmlFor={`${idPrefix}-tags-input`}
        className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
      >
        Search Tags
      </label>
      {!isReadOnly && (
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Tag
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={`${idPrefix}-tags-input`}
              type="text"
              value={tagDraft}
              onChange={(e) => onChangeTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  onAddTag();
                }
              }}
              placeholder="security, testing, backend"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={() => onAddTag()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Add
          </button>
        </div>
      )}
      {tags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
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
                    onClick={() => onRemoveTag(tag)}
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
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isReadOnly ? 'No tags assigned.' : 'Add tags to filter this item quickly in the library.'}
        </p>
      )}
    </div>
  );
}

export function FrontmatterValidationSection({
  kind,
  validationReport,
  validationTarget,
  activeSpecTab,
  isReadOnly,
  onChangeValidationTarget,
  onChangeActiveSpecTab,
  onApplyStandardTemplate,
}: {
  kind: 'agent' | 'skill';
  validationReport: DefinitionValidationReport;
  validationTarget: ValidationTarget;
  activeSpecTab: FrontmatterStandard;
  isReadOnly: boolean;
  onChangeValidationTarget: (target: ValidationTarget) => void;
  onChangeActiveSpecTab: (std: FrontmatterStandard) => void;
  onApplyStandardTemplate: (std: FrontmatterStandard) => void;
}) {
  const activeSpecResult =
    activeSpecTab === 'opencode' ? validationReport.opencode : validationReport.githubClaude;

  return (
    <section
      data-testid="frontmatter-validation-panel"
      className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Harness Spec Validation
        </h3>
        {!isReadOnly && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyStandardTemplate('opencode')}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              OpenCode template
            </button>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onApplyStandardTemplate('github-claude')}
              className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Claude template
            </button>
          </div>
        )}
      </div>

      <div>
        <label
          htmlFor={`validation-target-${kind}`}
          className="sr-only"
        >
          Validation standard enforcement
        </label>
        <select
          id={`validation-target-${kind}`}
          aria-label="Validation standard enforcement"
          value={validationTarget}
          onChange={(e) => onChangeValidationTarget(e.target.value as ValidationTarget)}
          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
        >
          <option value="either">Require OpenCode or GitHub / Claude</option>
          <option value="both">Require both OpenCode + GitHub / Claude</option>
          <option value="opencode">Require OpenCode only</option>
          <option value="github-claude">Require GitHub / Claude only</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-950 rounded-md">
        {(['opencode', 'github-claude'] as const).map((std) => {
          const res =
            std === 'opencode' ? validationReport.opencode : validationReport.githubClaude;
          const active = activeSpecTab === std;
          return (
            <button
              key={std}
              type="button"
              onClick={() => onChangeActiveSpecTab(std)}
              className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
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
              <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                {res.errors.length > 0
                  ? `${res.errors.length} err`
                  : res.warnings.length > 0
                    ? `${res.warnings.length} warn`
                    : 'OK'}
              </span>
            </button>
          );
        })}
      </div>

      {activeSpecResult.errors.length === 0 && activeSpecResult.warnings.length === 0 ? (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Valid {activeSpecResult.label} {kind === 'skill' ? 'SKILL.md' : 'agent'} frontmatter.
        </p>
      ) : (
        <ul className="space-y-1.5 text-[11px]">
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
    </section>
  );
}

export function mergePendingTagDraft(tags: string[], tagDraft: string): string[] {
  if (!tagDraft.trim()) return tags;
  const extra = tagDraft
    .split(',')
    .map((part) => normalizeTag(part))
    .filter(Boolean);
  return extra.length > 0 ? normalizeTags([...tags, ...extra]) : tags;
}

interface DefinitionEditorShellProps {
  kind: EditableDefinitionKind;
  kindTitle: string;
  title: string;
  onChangeTitle?: (title: string) => void;
  exportPath: string;
  isNew: boolean;
  isDirty: boolean;
  isReadOnly: boolean;
  isSaving: boolean;
  isActive: boolean;
  readOnlyReason?: string;
  error: string | null;
  markdownMode: EditorMarkdownMode;
  onChangeMarkdownMode: (mode: EditorMarkdownMode) => void;
  content: string;
  markdownLabel: string;
  markdownToolbarExtra?: ReactNode;
  onChangeContent: (next: string) => void;
  onSave: () => void;
  onClose: () => void;
  onDelete?: () => void;
  sidebarContent: ReactNode;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
}

export function DefinitionEditorShell({
  kind,
  kindTitle,
  title,
  onChangeTitle,
  exportPath,
  isNew,
  isDirty,
  isReadOnly,
  isSaving,
  isActive,
  readOnlyReason,
  error,
  markdownMode,
  onChangeMarkdownMode,
  content,
  markdownLabel,
  markdownToolbarExtra,
  onChangeContent,
  onSave,
  onClose,
  onDelete,
  sidebarContent,
  onDragOver,
  onDragLeave,
  onDrop,
}: DefinitionEditorShellProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Cmd/Ctrl+S saves the active editor tab
  useEffect(() => {
    if (!isActive || isReadOnly) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!isSaving) {
          onSave();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, isReadOnly, isSaving, onSave]);

  const lineCount = content ? content.split('\n').length : 0;
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  return (
    <div
      data-testid={`definition-editor-tab-${kind}`}
      className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Sticky Editor Action Header */}
      <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <div className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
            <KindIcon kind={kind} className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {kindTitle}
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
              <h1 className="min-w-0 font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {onChangeTitle ? (
                  <span className="relative inline-flex max-w-full">
                    <input
                      type="text"
                      aria-label={`${kindTitle} display name`}
                      value={title}
                      readOnly={isReadOnly}
                      onChange={(event) => onChangeTitle(event.target.value)}
                      placeholder={`Untitled ${kindTitle}`}
                      size={Math.min(36, Math.max(14, title.length + 1))}
                      className="max-w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 pl-2 pr-7 py-1 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 placeholder:text-slate-400 read-only:border-transparent read-only:bg-transparent read-only:p-0"
                    />
                    {!isReadOnly && (
                      <Pencil className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
                    )}
                  </span>
                ) : (
                  title || (isNew ? `Untitled ${kindTitle}` : kindTitle)
                )}
              </h1>
              {isDirty && !isReadOnly && (
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                  Unsaved
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {exportPath}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Split / Source / Preview switcher */}
          <div
            role="group"
            aria-label="Markdown display mode"
            className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80"
          >
            {(
              [
                { id: 'split', label: 'Split', Icon: Columns2 },
                { id: 'source', label: 'Source', Icon: FileCode2 },
                { id: 'preview', label: 'Preview', Icon: Eye },
              ] as const
            ).map(({ id, label, Icon }) => {
              const pressed = markdownMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => onChangeMarkdownMode(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    pressed
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {!isNew && !isReadOnly && onDelete && (
            confirmingDelete ? (
              <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50">
                <span className="text-[11px] font-medium text-red-700 dark:text-red-300 whitespace-nowrap">
                  Delete?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDelete(false);
                    onDelete();
                  }}
                  className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded transition-colors whitespace-nowrap"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 border border-transparent hover:border-red-200 dark:hover:border-red-900 rounded-md transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete
              </button>
            )
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            Close Tab
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving}
              data-testid="definition-editor-save-button"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              {isSaving
                ? 'Saving…'
                : isNew
                  ? `Create ${kindTitle}`
                  : 'Save Changes'}
            </button>
          )}
        </div>
      </div>

      {/* Flush notice strips */}
      {isReadOnly && (
        <div
          data-testid="definition-readonly-banner"
          className="shrink-0 px-4 sm:px-6 py-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800"
        >
          {readOnlyReason || 'Read-only — sign in to edit your own items.'}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="shrink-0 px-4 sm:px-6 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900"
        >
          {error}
        </div>
      )}

      {/* Main 2-Column Workbench */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Structured Configuration Sidebar */}
        <aside className="w-full lg:w-[348px] xl:w-[384px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-y-auto max-h-[42dvh] lg:max-h-none p-4 sm:p-5 space-y-5">
          {sidebarContent}
        </aside>

        {/* Right Markdown Authoring Pane */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-slate-950 overflow-hidden">
          <div className="shrink-0 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`editor-markdown-${kind}`}
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {markdownLabel}
            </label>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              {markdownToolbarExtra}
              <span className="font-mono tabular-nums whitespace-nowrap">
                {lineCount} lines · {wordCount} words
              </span>
            </div>
          </div>

          <div
            className={`flex-1 min-h-0 grid overflow-hidden ${
              markdownMode === 'split'
                ? 'grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 dark:divide-slate-800'
                : 'grid-cols-1'
            }`}
          >
            {markdownMode !== 'preview' && (
              <div className="min-h-0 flex flex-col overflow-hidden">
                <textarea
                  id={`editor-markdown-${kind}`}
                  readOnly={isReadOnly}
                  value={content}
                  spellCheck={false}
                  onChange={(e) => {
                    if (!isReadOnly) onChangeContent(e.target.value);
                  }}
                  className="flex-1 w-full h-full resize-none p-4 sm:p-5 font-mono text-xs sm:text-[13px] leading-relaxed bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none read-only:bg-slate-50 dark:read-only:bg-slate-950/60"
                />
              </div>
            )}

            {markdownMode !== 'source' && (
              <div className="min-h-0 overflow-y-auto bg-slate-50/40 dark:bg-slate-900/30 p-5 sm:p-6">
                <div className="max-w-3xl mx-auto">
                  <MarkdownPreview markdown={content} />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
