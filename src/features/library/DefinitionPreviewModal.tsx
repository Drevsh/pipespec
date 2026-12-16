import { useEffect } from 'react';
import { Paperclip, X } from 'lucide-react';
import type { BinaryFileAsset, DefinitionKind, MarkdownDefinition } from '../../types/pipeline';
import { formatBinaryFileSize } from '../../utils/binaryFiles';
import { getExportFolder } from '../../utils/markdownParser';
import {
  getSkillAttachedFiles,
  resolveSkillAttachmentRelativePath,
} from '../../utils/skillAttachments';
import { getTagColors } from '../../utils/tagColors';
import { MarkdownPreview } from '../../components/MarkdownPreview';

interface DefinitionPreviewModalProps {
  definition: MarkdownDefinition;
  kindDisplay: string;
  binaryFileById: Map<string, BinaryFileAsset>;
  onOpenInEditor?: () => void;
  onClose: () => void;
}

export function DefinitionPreviewModal({
  definition,
  kindDisplay,
  binaryFileById,
  onOpenInEditor,
  onClose,
}: DefinitionPreviewModalProps) {
  const kind: DefinitionKind = definition.kind;
  const previewTags = definition.tags || [];
  const previewAttachments = kind === 'skill' ? getSkillAttachedFiles(definition) : [];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="def-modal-title"
      data-testid="definition-preview-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="def-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {`${kindDisplay}: ${definition.name}`}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              {getExportFolder(kind)}/{definition.filename}
            </p>
            {previewTags.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {previewTags.map((tag) => (
                  <span
                    key={tag}
                    className={`inline-flex items-center px-1.5 py-0.5 font-mono text-[10.5px] border rounded ${getTagColors(tag).inline}`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close definition preview"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Markdown Preview Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <MarkdownPreview markdown={definition.content} />

          {previewAttachments.length > 0 && (
            <div
              data-testid="preview-skill-attached-files"
              className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Paperclip
                    className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  Attached Files
                </h3>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {previewAttachments.length}{' '}
                  {previewAttachments.length === 1 ? 'file' : 'files'}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/70 dark:bg-slate-800/40">
                {previewAttachments.map((att) => {
                  const asset = binaryFileById.get(att.binaryFileId);
                  const relPath = asset
                    ? resolveSkillAttachmentRelativePath(att, asset)
                    : att.relativePath || att.binaryFileId;
                  return (
                    <li
                      key={att.binaryFileId}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {asset ? asset.name : `Unavailable file (${att.binaryFileId})`}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {relPath}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {asset ? formatBinaryFileSize(asset.sizeBytes) : 'Missing'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {onOpenInEditor ? 'Preview only' : 'Preview only · Edit in the Library drawer'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenInEditor && (
              <button
                type="button"
                onClick={onOpenInEditor}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
              >
                Open in Editor Tab
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
