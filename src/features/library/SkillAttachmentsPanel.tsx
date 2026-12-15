import React, { useRef } from 'react';
import { Paperclip, Upload, X } from 'lucide-react';
import type { BinaryFileAsset, SkillAttachedFile } from '../../types/pipeline';
import { formatBinaryFileSize, MAX_BINARY_FILE_LABEL } from '../../utils/binaryFiles';
import { MAX_SKILL_ATTACHED_FILES } from '../../utils/skillAttachments';

interface SkillAttachmentsPanelProps {
  attachedFiles: SkillAttachedFile[];
  binaryFileById: Map<string, BinaryFileAsset>;
  availableBinaryFilesToAttach: BinaryFileAsset[];
  isReadOnly: boolean;
  canUpload: boolean;
  uploadingAttachment: boolean;
  attachmentError: string | null;
  isAttachmentDragOver: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onUploadFiles: (files: FileList | File[] | null) => void | Promise<void>;
  onAttachExisting: (binaryFileId: string) => void;
  onRemoveAttached: (binaryFileId: string) => void;
  onChangeRelativePath: (binaryFileId: string, nextPath: string) => void;
}

export function SkillAttachmentsPanel({
  attachedFiles,
  binaryFileById,
  availableBinaryFilesToAttach,
  isReadOnly,
  canUpload,
  uploadingAttachment,
  attachmentError,
  isAttachmentDragOver,
  onDragOver,
  onDragLeave,
  onDrop,
  onUploadFiles,
  onAttachExisting,
  onRemoveAttached,
  onChangeRelativePath,
}: SkillAttachmentsPanelProps) {
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      data-testid="skill-attached-files-editor"
      data-drag-over={isAttachmentDragOver ? 'true' : 'false'}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`border rounded-md p-3 space-y-2.5 transition-colors ${
        isAttachmentDragOver
          ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/35 ring-2 ring-blue-500/20'
          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Paperclip
            className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Attached Files
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
            {attachedFiles.length} / {MAX_SKILL_ATTACHED_FILES}
          </span>
        </div>

        {!isReadOnly && canUpload && (
          <>
            <button
              type="button"
              data-testid="skill-upload-attachment-btn"
              disabled={uploadingAttachment || attachedFiles.length >= MAX_SKILL_ATTACHED_FILES}
              onClick={() => attachmentInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              {uploadingAttachment ? 'Uploading...' : 'Upload file'}
            </button>
            <input
              ref={attachmentInputRef}
              type="file"
              multiple
              aria-label="Upload binary files to attach to this skill"
              className="hidden"
              onChange={(e) => {
                void onUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </>
        )}
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Exported inside this skill&apos;s folder and linked automatically wherever this skill is assigned.
      </p>

      {!isReadOnly && canUpload && (
        <button
          type="button"
          data-testid="skill-attached-files-dropzone"
          data-drag-over={isAttachmentDragOver ? 'true' : 'false'}
          disabled={uploadingAttachment || attachedFiles.length >= MAX_SKILL_ATTACHED_FILES}
          onClick={() => attachmentInputRef.current?.click()}
          className={`w-full px-3 py-2.5 rounded-md border-2 border-dashed text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 disabled:cursor-not-allowed ${
            isAttachmentDragOver
              ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
              : 'border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-white/70 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200'
          }`}
        >
          <div className="flex flex-col items-center justify-center gap-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium">
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {uploadingAttachment
                ? 'Uploading attached files...'
                : attachedFiles.length >= MAX_SKILL_ATTACHED_FILES
                  ? `Maximum ${MAX_SKILL_ATTACHED_FILES} attached files reached`
                  : isAttachmentDragOver
                    ? 'Drop files here to upload & attach'
                    : 'Drop files here or click to attach'}
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Any file type · Max <span className="font-mono">{MAX_BINARY_FILE_LABEL}</span> per file · Up to{' '}
              <span className="font-mono">{MAX_SKILL_ATTACHED_FILES}</span> files
            </span>
          </div>
        </button>
      )}

      {attachmentError && (
        <div
          role="alert"
          data-testid="skill-attachment-error"
          className="px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded"
        >
          {attachmentError}
        </div>
      )}

      {attachedFiles.length === 0 ? (
        (!canUpload || isReadOnly) && (
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            {isReadOnly
              ? 'No files attached to this skill.'
              : 'No files attached yet. Sign in to upload or drop new files here.'}
          </p>
        )
      ) : (
        <ul className="space-y-1.5">
          {attachedFiles.map((att) => {
            const asset = binaryFileById.get(att.binaryFileId);
            const displayPath = att.relativePath ?? (asset ? asset.filename : att.binaryFileId);
            return (
              <li
                key={att.binaryFileId}
                data-testid={`skill-attached-file-row-${att.binaryFileId}`}
                className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {asset ? asset.name : `Unavailable file (${att.binaryFileId})`}
                    </span>
                    <span className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 shrink-0">
                      · {asset ? formatBinaryFileSize(asset.sizeBytes) : 'Missing'}
                    </span>
                  </div>
                  {isReadOnly ? (
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {displayPath}
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 shrink-0">
                        path:
                      </span>
                      <input
                        type="text"
                        aria-label={`Relative path for ${asset ? asset.name : att.binaryFileId}`}
                        value={att.relativePath ?? (asset ? asset.filename : '')}
                        onChange={(e) => onChangeRelativePath(att.binaryFileId, e.target.value)}
                        placeholder={asset ? asset.filename : 'file.bin'}
                        className="flex-1 min-w-0 px-2 py-0.5 font-mono text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  )}
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => onRemoveAttached(att.binaryFileId)}
                    aria-label={`Detach ${asset ? asset.name : att.binaryFileId} from skill`}
                    className="self-end sm:self-center p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!isReadOnly &&
        availableBinaryFilesToAttach.length > 0 &&
        attachedFiles.length < MAX_SKILL_ATTACHED_FILES && (
          <div className="pt-1">
            <select
              aria-label="Attach existing file from library"
              data-testid="skill-attach-existing-select"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onAttachExisting(e.target.value);
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
            >
              <option value="">+ Attach existing file from Files library...</option>
              {availableBinaryFilesToAttach.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.name} ({file.filename} · {formatBinaryFileSize(file.sizeBytes)})
                </option>
              ))}
            </select>
          </div>
        )}
    </div>
  );
}
