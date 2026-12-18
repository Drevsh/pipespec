import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  File as FileIcon,
  Lock,
  Paperclip,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BinaryFileAsset } from '../types/pipeline';
import {
  deriveBinaryDisplayName,
  formatBinaryFileSize,
  isSafeDownloadUrl,
  MAX_BINARY_FILE_LABEL,
  validateBinaryFileUpload,
} from '../utils/binaryFiles';
import { normalizeTags } from '../utils/markdownParser';

export interface BinaryFileUploadSubmit {
  file: File;
  name: string;
  description: string;
  tags: string[];
  assignToWorkflow: boolean;
  assignToSelectedStation: boolean;
}

interface BinaryFileModalProps {
  initialFile: BinaryFileAsset | null;
  initialSelectedFile?: File | null;
  selectedStationLabel?: string | null;
  defaultAssignToWorkflow?: boolean;
  defaultAssignToSelectedStation?: boolean;
  canContribute: boolean;
  readOnly?: boolean;
  readOnlyReason?: string;
  onRequestSignIn?: () => void;
  onUpload: (input: BinaryFileUploadSubmit) => Promise<boolean>;
  onUpdate: (asset: BinaryFileAsset, replacementFile?: File | null) => Promise<boolean>;
  onDelete?: (asset: BinaryFileAsset) => Promise<boolean>;
  onClose: () => void;
}

export function BinaryFileModal({
  initialFile,
  initialSelectedFile = null,
  selectedStationLabel = null,
  defaultAssignToWorkflow = false,
  defaultAssignToSelectedStation = false,
  canContribute,
  readOnly = false,
  readOnlyReason,
  onRequestSignIn,
  onUpload,
  onUpdate,
  onDelete,
  onClose,
}: BinaryFileModalProps) {
  const isEditing = Boolean(initialFile);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(initialSelectedFile);
  const [name, setName] = useState(
    initialFile?.name ??
      (initialSelectedFile ? deriveBinaryDisplayName(initialSelectedFile.name) : ''),
  );
  const [description, setDescription] = useState(initialFile?.description ?? '');
  const [tagsText, setTagsText] = useState((initialFile?.tags ?? []).join(', '));
  const [assignToWorkflow, setAssignToWorkflow] = useState(defaultAssignToWorkflow);
  const [assignToSelectedStation, setAssignToSelectedStation] = useState(
    Boolean(selectedStationLabel) && defaultAssignToSelectedStation,
  );
  const [isDragOver, setIsDragOver] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const canAcceptFileDrop = !readOnly && !submitting && (isEditing || canContribute);

  useEffect(() => {
    if (initialSelectedFile) {
      const check = validateBinaryFileUpload({
        name: initialSelectedFile.name,
        size: initialSelectedFile.size,
        type: initialSelectedFile.type,
      });
      if (!check.valid) {
        setValidationError(check.error);
      }
    }
  }, [initialSelectedFile]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handlePickFile = (file: File | null) => {
    setValidationError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const check = validateBinaryFileUpload({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!check.valid) {
      setSelectedFile(null);
      setValidationError(check.error);
      return;
    }
    setSelectedFile(file);
    if (!name.trim()) {
      setName(deriveBinaryDisplayName(check.sanitizedFilename));
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!canAcceptFileDrop) return;
    if (
      e.dataTransfer.types &&
      e.dataTransfer.types.length > 0 &&
      !Array.from(e.dataTransfer.types).includes('Files')
    ) {
      return;
    }
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!canAcceptFileDrop) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!canAcceptFileDrop) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (!canAcceptFileDrop) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      handlePickFile(dropped);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || submitting) return;

    const tags = normalizeTags(
      tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    );

    if (isEditing && initialFile) {
      if (!name.trim()) {
        setValidationError('Display name is required.');
        return;
      }
      if (selectedFile) {
        const check = validateBinaryFileUpload({
          name: selectedFile.name,
          size: selectedFile.size,
          type: selectedFile.type,
        });
        if (!check.valid) {
          setValidationError(check.error);
          return;
        }
      }
      setSubmitting(true);
      setValidationError(null);
      try {
        const ok = await onUpdate(
          {
            ...initialFile,
            name: name.trim(),
            description: description.trim(),
            tags,
            updatedAt: new Date().toISOString(),
          },
          selectedFile,
        );
        if (ok) onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!canContribute) {
      setValidationError('Sign in as admin to upload files to the shared library.');
      return;
    }
    if (!selectedFile) {
      setValidationError('Choose a file to upload.');
      return;
    }
    const check = validateBinaryFileUpload({
      name: selectedFile.name,
      size: selectedFile.size,
      type: selectedFile.type,
    });
    if (!check.valid) {
      setValidationError(check.error);
      return;
    }

    setSubmitting(true);
    setValidationError(null);
    try {
      const ok = await onUpload({
        file: selectedFile,
        name: name.trim() || deriveBinaryDisplayName(check.sanitizedFilename),
        description: description.trim(),
        tags,
        assignToWorkflow,
        assignToSelectedStation: Boolean(selectedStationLabel) && assignToSelectedStation,
      });
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!initialFile || !onDelete || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onDelete(initialFile);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const safeDownloadHref =
    initialFile?.downloadUrl && isSafeDownloadUrl(initialFile.downloadUrl)
      ? initialFile.downloadUrl
      : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="binary-file-modal-title"
      data-testid="binary-file-modal"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        data-testid="binary-file-modal-card"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full max-w-lg bg-white dark:bg-slate-900 border rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] transition-colors ${
          isDragOver
            ? 'border-blue-500 ring-2 ring-blue-500/30 dark:border-blue-400'
            : 'border-slate-200 dark:border-slate-700'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip
              className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0"
              aria-hidden="true"
            />
            <h2
              id="binary-file-modal-title"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {isEditing
                ? readOnly
                  ? 'Inspect Attached File'
                  : 'Edit Attached File'
                : 'Upload File Attachment'}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {readOnly && readOnlyReason && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>{readOnlyReason}</span>
            </div>
          )}

          {!isEditing && !canContribute && (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              <span>Sign in as admin to upload files (max {MAX_BINARY_FILE_LABEL}).</span>
              {onRequestSignIn && (
                <button
                  type="button"
                  onClick={onRequestSignIn}
                  className="px-2.5 py-1 text-xs font-medium bg-amber-700 hover:bg-amber-800 text-white rounded shrink-0"
                >
                  Sign in
                </button>
              )}
            </div>
          )}

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Hidden file input shared by upload and replace flows */}
          {(!isEditing || !readOnly) && (
            <input
              ref={fileInputRef}
              type="file"
              data-testid="binary-file-input"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                handlePickFile(f);
                e.target.value = '';
              }}
              className="hidden"
            />
          )}

          {/* Upload dropzone OR existing file metadata card + replacement dropzone */}
          {!isEditing ? (
            <div>
              <button
                type="button"
                data-testid="binary-file-dropzone"
                disabled={submitting}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full p-5 rounded-lg border-2 border-dashed text-center cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  isDragOver
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                {selectedFile ? (
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <FileIcon className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                      <span className="truncate max-w-xs">{selectedFile.name}</span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {formatBinaryFileSize(selectedFile.size)} ·{' '}
                      {selectedFile.type || 'application/octet-stream'}
                    </p>
                    <p className="text-[11px] text-blue-700 dark:text-blue-400 pt-1">
                      Click or drop another file to replace
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Upload
                      className="w-5 h-5 text-slate-400 dark:text-slate-500 mx-auto"
                      aria-hidden="true"
                    />
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Drop any file here or click to browse
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      PDFs, images, spreadsheets, archives, schemas, or any binary/text file · Max{' '}
                      <span className="font-mono font-medium">{MAX_BINARY_FILE_LABEL}</span>
                    </p>
                  </div>
                )}
              </button>
            </div>
          ) : (
            initialFile && (
              <div className="space-y-2.5">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      files/{initialFile.filename}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {formatBinaryFileSize(initialFile.sizeBytes)} · {initialFile.mimeType}
                    </div>
                  </div>
                  {safeDownloadHref && (
                    <a
                      href={safeDownloadHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={initialFile.filename}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download
                    </a>
                  )}
                </div>

                {!readOnly && (
                  selectedFile ? (
                    <div
                      data-testid="binary-file-replacement-preview"
                      className={`p-3 rounded-lg border-2 border-dashed transition-colors ${
                        isDragOver
                          ? 'border-blue-600 bg-blue-50/90 dark:bg-blue-950/60'
                          : 'border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-950/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                            <RefreshCw className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{selectedFile.name}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-blue-800/80 dark:text-blue-300/80">
                            {formatBinaryFileSize(selectedFile.size)} ·{' '}
                            {selectedFile.type || 'application/octet-stream'}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            Will replace <span className="font-mono">files/{initialFile.filename}</span> when saved.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => fileInputRef.current?.click()}
                            className="px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              setSelectedFile(null);
                              setValidationError(null);
                            }}
                            aria-label="Keep current file"
                            className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded"
                          >
                            Keep current
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="binary-file-dropzone"
                      disabled={submitting}
                      onClick={() => fileInputRef.current?.click()}
                      className={`w-full px-4 py-3.5 rounded-lg border-2 border-dashed text-center cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                        isDragOver
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/40 dark:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                        <Upload
                          className={`w-4 h-4 shrink-0 ${
                            isDragOver
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          {isDragOver
                            ? 'Drop file to replace attachment'
                            : 'Drop a new file here or click to replace'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Replaces stored file content in place · Max{' '}
                        <span className="font-mono font-medium">{MAX_BINARY_FILE_LABEL}</span>
                      </p>
                    </button>
                  )
                )}
              </div>
            )
          )}

          {/* Display Name */}
          <div>
            <label
              htmlFor="binary-file-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Display Name
            </label>
            <input
              id="binary-file-name"
              type="text"
              value={name}
              disabled={readOnly || submitting}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Architecture Diagram or Checkout OpenAPI Spec"
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>

          {/* Optional Agent Description */}
          <div>
            <label
              htmlFor="binary-file-description"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Description for AI Agents{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
            </label>
            <textarea
              id="binary-file-description"
              rows={3}
              value={description}
              disabled={readOnly || submitting}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this file contains and when an AI agent should read or inspect it. Emitted directly in WORKFLOW.md."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>

          {/* Tags */}
          <div>
            <label
              htmlFor="binary-file-tags"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Tags{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">
                (comma-separated, optional)
              </span>
            </label>
            <input
              id="binary-file-tags"
              type="text"
              value={tagsText}
              disabled={readOnly || submitting}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="e.g. architecture, spec, reference"
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>

          {/* Quick assignment checkboxes on new upload */}
          {!isEditing && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Assign immediately after upload
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignToWorkflow}
                  disabled={submitting}
                  onChange={(e) => setAssignToWorkflow(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                />
                <span>Attach globally to active workflow</span>
              </label>
              {selectedStationLabel && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignToSelectedStation}
                    disabled={submitting}
                    onChange={(e) => setAssignToSelectedStation(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="truncate">
                    Attach to selected station (<strong>{selectedStationLabel}</strong>)
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              {isEditing && onDelete && !readOnly && (
                confirmingDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmDelete}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmingDelete(false)}
                      className="px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Delete File
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md"
              >
                {readOnly ? 'Close' : 'Cancel'}
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  data-testid="binary-file-submit-button"
                  disabled={submitting || (!isEditing && (!selectedFile || !canContribute))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors"
                >
                  {submitting
                    ? isEditing
                      ? selectedFile
                        ? 'Updating File...'
                        : 'Saving...'
                      : 'Uploading...'
                    : isEditing
                      ? selectedFile
                        ? 'Save & Replace File'
                        : 'Save Changes'
                      : 'Upload File'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
