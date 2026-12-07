import { Download, Eye, Globe, Paperclip, Pencil, Trash2 } from 'lucide-react';
import type { BinaryFileAsset } from '../../types/pipeline';
import { formatBinaryFileSize, hasSafeDownloadUrl } from '../../utils/binaryFiles';
import { getTagColors } from '../../utils/tagColors';

interface BinaryFilesSectionProps {
  files: BinaryFileAsset[];
  globalBinaryFileIds: string[];
  selectedTag: string | null;
  canEditBinaryFile?: (fileId: string) => boolean;
  canDeleteBinaryFile?: (fileId: string) => boolean;
  onToggleTag: (tag: string) => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onDeleteBinaryFile?: (file: BinaryFileAsset) => void;
}

export function BinaryFilesSection({
  files,
  globalBinaryFileIds,
  selectedTag,
  canEditBinaryFile,
  canDeleteBinaryFile,
  onToggleTag,
  onToggleWorkflowBinaryFile,
  onEditBinaryFile,
  onDeleteBinaryFile,
}: BinaryFilesSectionProps) {
  return (
    <>
      {/* Mobile Stacked List (< md) */}
      <div
        data-testid="library-files-mobile-list"
        className="md:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden"
      >
        {files.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            No uploaded files match your current filter.
          </div>
        ) : (
          files.map((file) => {
            const assignedGlobally = globalBinaryFileIds.includes(file.id);
            const canEdit = !canEditBinaryFile || canEditBinaryFile(file.id);
            const canDelete = !canDeleteBinaryFile || canDeleteBinaryFile(file.id);
            const safeUrl = hasSafeDownloadUrl(file.downloadUrl) ? file.downloadUrl : null;

            return (
              <div key={file.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex items-start gap-2">
                    <Paperclip
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {file.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {file.description || 'No description provided for agents.'}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {formatBinaryFileSize(file.sizeBytes)}
                  </span>
                </div>

                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  files/{file.filename} · {file.mimeType || 'application/octet-stream'}
                </div>

                {file.tags && file.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {file.tags.map((tag) => {
                      const palette = getTagColors(tag);
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onToggleTag(tag)}
                          className={`px-1.5 py-0.5 font-mono text-[10.5px] rounded border transition-colors cursor-pointer ${
                            active ? palette.inlineActive : palette.inline
                          }`}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {onToggleWorkflowBinaryFile ? (
                    <button
                      type="button"
                      aria-pressed={assignedGlobally}
                      onClick={() => onToggleWorkflowBinaryFile(file.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        assignedGlobally
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      {assignedGlobally ? 'Workflow ✓' : '+ Workflow'}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-1.5">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        download={file.filename}
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label={`Download ${file.name}`}
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                    {onEditBinaryFile && (
                      <button
                        type="button"
                        onClick={() => onEditBinaryFile(file)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors"
                      >
                        {canEdit ? (
                          <>
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            Edit
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            View
                          </>
                        )}
                      </button>
                    )}
                    {canDelete && onDeleteBinaryFile && (
                      <button
                        type="button"
                        onClick={() => onDeleteBinaryFile(file)}
                        aria-label={`Delete ${file.name}`}
                        className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div
        data-testid="library-files-table"
        className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto"
      >
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">File, Description &amp; Tags</th>
              <th className="py-2.5 px-4">Type &amp; Size</th>
              <th className="py-2.5 px-4">Export Path</th>
              <th className="py-2.5 px-4">Active Workflow</th>
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {files.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-400 dark:text-slate-500">
                  No uploaded files match your current filter.
                </td>
              </tr>
            ) : (
              files.map((file) => {
                const assignedGlobally = globalBinaryFileIds.includes(file.id);
                const canEdit = !canEditBinaryFile || canEditBinaryFile(file.id);
                const canDelete = !canDeleteBinaryFile || canDeleteBinaryFile(file.id);
                const safeUrl = hasSafeDownloadUrl(file.downloadUrl) ? file.downloadUrl : null;

                return (
                  <tr
                    key={file.id}
                    data-testid={`library-file-row-${file.id}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-4 max-w-md">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <Paperclip
                          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{file.name}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {file.description || (
                          <span className="italic text-slate-400 dark:text-slate-500">
                            No agent description — click Edit to add one
                          </span>
                        )}
                      </div>
                      {file.tags && file.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {file.tags.map((tag) => {
                            const palette = getTagColors(tag);
                            const active = selectedTag === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onToggleTag(tag)}
                                className={`px-1.5 py-px font-mono text-[10.5px] rounded border transition-colors cursor-pointer ${
                                  active ? palette.inlineActive : palette.inline
                                }`}
                              >
                                #{tag}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatBinaryFileSize(file.sizeBytes)}
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 max-w-[180px] truncate">
                        {file.mimeType || 'application/octet-stream'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      files/{file.filename}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {onToggleWorkflowBinaryFile && (
                        <button
                          type="button"
                          aria-pressed={assignedGlobally}
                          onClick={() => onToggleWorkflowBinaryFile(file.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                            assignedGlobally
                              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          <Globe className="w-3 h-3" aria-hidden="true" />
                          {assignedGlobally ? 'Attached ✓' : '+ Attach'}
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            download={file.filename}
                            rel="noopener noreferrer"
                            aria-label={`Download ${file.name}`}
                            title={`Download ${file.filename}`}
                            className="inline-flex items-center p-1 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                        {onEditBinaryFile && (
                          <button
                            type="button"
                            onClick={() => onEditBinaryFile(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                          >
                            {canEdit ? (
                              <>
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                Edit
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" aria-hidden="true" />
                                View
                              </>
                            )}
                          </button>
                        )}
                        {canDelete && onDeleteBinaryFile && (
                          <button
                            type="button"
                            onClick={() => onDeleteBinaryFile(file)}
                            aria-label={`Delete ${file.name}`}
                            className="inline-flex items-center p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
