import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Globe,
  GripVertical,
  Paperclip,
  Pencil,
  Upload,
} from 'lucide-react';
import type { BinaryFileAsset, CanvasStation } from '../../types/pipeline';
import { formatBinaryFileSize } from '../../utils/binaryFiles';
import { hasNativeFileDrag } from '../../utils/droppedBinaryFiles';

interface SidebarFilesSectionProps {
  binaryFiles: BinaryFileAsset[];
  globalBinaryFileIds: string[];
  selectedStation: CanvasStation | null;
  isExpanded: boolean;
  isDropTarget: boolean;
  onToggleExpand: () => void;
  onSetDropTarget: (active: boolean) => void;
  canContribute: boolean;
  canEditBinaryFile?: (fileId: string) => boolean;
  selectedTag: string | null;
  onToggleTag: (tag: string) => void;
  onUploadBinaryFile?: (initialFile?: File) => void;
  onDropBinaryFiles?: (files: File[]) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onToggleStationBinaryFile?: (fileId: string) => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
}

export function SidebarFilesSection({
  binaryFiles,
  globalBinaryFileIds,
  selectedStation,
  isExpanded,
  isDropTarget,
  onToggleExpand,
  onSetDropTarget,
  canContribute,
  canEditBinaryFile,
  selectedTag,
  onToggleTag,
  onUploadBinaryFile,
  onDropBinaryFiles,
  onEditBinaryFile,
  onToggleStationBinaryFile,
  onToggleWorkflowBinaryFile,
}: SidebarFilesSectionProps) {
  return (
    <section
      data-testid="library-section-files"
      onDragOver={(e) => {
        if (hasNativeFileDrag(e.dataTransfer)) {
          e.preventDefault();
          onSetDropTarget(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onSetDropTarget(false);
        }
      }}
      onDrop={(e) => {
        if (hasNativeFileDrag(e.dataTransfer)) {
          e.preventDefault();
          onSetDropTarget(false);
          onDropBinaryFiles?.(Array.from(e.dataTransfer.files));
        }
      }}
      className={
        isDropTarget ? 'bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-500' : ''
      }
    >
      <div className="sticky top-0 z-10 h-8 px-2.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
        <button
          type="button"
          data-testid="toggle-section-files"
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 min-w-0 flex-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          {isExpanded ? (
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
            Files
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
            {binaryFiles.length}
          </span>
        </button>

        {onUploadBinaryFile && (
          <button
            type="button"
            data-testid="upload-binary-file-button"
            onClick={() => onUploadBinaryFile()}
            aria-label="Upload file (up to 10 MB)"
            title={
              canContribute
                ? 'Upload any file (up to 10 MB)'
                : 'Sign in with Google to upload files'
            }
            className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 ${
              canContribute
                ? 'text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
            }`}
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
          {binaryFiles.length === 0 ? (
            <div className="px-3.5 py-3 text-[11px] text-slate-400 dark:text-slate-500">
              No files uploaded yet. Drop any file here or click Upload (max 10 MB).
            </div>
          ) : (
            binaryFiles.map((file) => {
              const globalActive = globalBinaryFileIds.includes(file.id);
              const stationAssigned = Boolean(
                selectedStation && (selectedStation.binaryFileIds || []).includes(file.id),
              );
              const canQuickAssignStation = Boolean(
                selectedStation && onToggleStationBinaryFile,
              );

              return (
                <div
                  key={file.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/x-pipespec-file',
                      JSON.stringify({ id: file.id }),
                    );
                    e.dataTransfer.setData('text/plain', `pipespec:file:${file.id}`);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  data-testid={`library-file-${file.id}`}
                  className="group px-2.5 py-2 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-grab active:cursor-grabbing"
                >
                  <div className="flex items-start gap-1.5">
                    <GripVertical
                      className="w-3 h-3 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Paperclip
                            className={`w-3.5 h-3.5 shrink-0 ${
                              globalActive || stationAssigned
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span
                            className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate"
                            title={file.description || file.filename}
                          >
                            {file.name}
                          </span>
                        </div>

                        {onEditBinaryFile && (
                          <button
                            type="button"
                            onClick={() => onEditBinaryFile(file)}
                            aria-label={
                              !canEditBinaryFile || canEditBinaryFile(file.id)
                                ? `Edit file ${file.name}`
                                : `Inspect file ${file.name}`
                            }
                            title={
                              !canEditBinaryFile || canEditBinaryFile(file.id)
                                ? `Edit ${file.filename}`
                                : `Inspect ${file.filename}`
                            }
                            className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors opacity-70 xl:opacity-0 xl:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
                          >
                            {!canEditBinaryFile || canEditBinaryFile(file.id) ? (
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Eye className="w-3 h-3" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="mt-0.5 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                        {file.filename} · {formatBinaryFileSize(file.sizeBytes)}
                      </div>

                      {file.description && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                          {file.description}
                        </p>
                      )}

                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        {canQuickAssignStation && (
                          <button
                            type="button"
                            data-testid={`quick-assign-file-${file.id}`}
                            aria-pressed={stationAssigned}
                            onClick={() => onToggleStationBinaryFile?.(file.id)}
                            aria-label={
                              stationAssigned
                                ? `Detach ${file.name} from ${selectedStation?.label}`
                                : `Attach ${file.name} to ${selectedStation?.label}`
                            }
                            className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              stationAssigned
                                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                                : 'text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                            }`}
                          >
                            {stationAssigned ? (
                              <>
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>Assigned</span>
                              </>
                            ) : (
                              <span>+ Station</span>
                            )}
                          </button>
                        )}
                        {onToggleWorkflowBinaryFile && (
                          <button
                            type="button"
                            data-testid={`toggle-workflow-file-${file.id}`}
                            onClick={() => onToggleWorkflowBinaryFile(file.id)}
                            aria-pressed={globalActive}
                            title={
                              globalActive
                                ? 'Attached globally to workflow — click to detach'
                                : 'Attach to entire workflow'
                            }
                            aria-label={`${globalActive ? 'Detach' : 'Attach'} ${file.name} ${globalActive ? 'from' : 'to'} whole workflow`}
                            className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              globalActive
                                ? 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <Globe className="w-3 h-3" aria-hidden="true" />
                            <span>{globalActive ? 'Global ✓' : 'Global'}</span>
                          </button>
                        )}
                      </div>

                      {file.tags && file.tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {file.tags.map((tag) => {
                            const isActive = selectedTag === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={isActive}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTag(tag);
                                }}
                                className={`font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:underline ${
                                  isActive
                                    ? 'font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2'
                                    : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
                                }`}
                              >
                                #{tag}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
