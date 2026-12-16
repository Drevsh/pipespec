import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  CanvasStation,
  MarkdownDefinition,
  WorkflowVariable,
} from '../../types/pipeline';
import type { StationArtifactContract } from '../../utils/artifactContracts';
import { formatBinaryFileSize } from '../../utils/binaryFiles';
import {
  getSkillAttachedFiles,
  resolveSkillLinkedFilesForSkillIds,
} from '../../utils/skillAttachments';

interface StationInspectorViewProps {
  station: CanvasStation;
  defMap: Map<string, MarkdownDefinition>;
  binaryFileMap?: Map<string, BinaryFileAsset>;
  harnessLabel: string;
  workflowVariables: WorkflowVariable[];
  contract?: StationArtifactContract;
  onUpdateStation: (stationId: string, patch: Partial<CanvasStation>) => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveBinaryFileFromStation?: (stationId: string, fileId: string) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onDuplicateStation?: (stationId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onEditDefinition: (
    def: MarkdownDefinition,
    options?: { initialMarkdownView?: 'source' | 'preview'; previewOnly?: boolean },
  ) => void;
}

export function StationInspectorView({
  station,
  defMap,
  binaryFileMap = new Map<string, BinaryFileAsset>(),
  harnessLabel,
  workflowVariables,
  contract,
  onUpdateStation,
  onRemoveFromStation,
  onRemoveBinaryFileFromStation,
  onEditBinaryFile,
  onDuplicateStation,
  onDeleteStation,
  onEditDefinition,
}: StationInspectorViewProps) {
  const sourceDef = defMap.get(station.definitionId);
  const stationBinaryFileIds = station.binaryFileIds || [];
  const skillLinkedFiles = resolveSkillLinkedFilesForSkillIds(
    station.skillIds || [],
    Array.from(defMap.values()),
    Array.from(binaryFileMap.values()),
  );
  const totalAttachedFileCount = stationBinaryFileIds.length + skillLinkedFiles.length;

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Station Configuration
          </h3>
          {sourceDef && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEditDefinition(sourceDef, { previewOnly: true })}
                aria-label="Preview station"
                title="Preview station"
                className="p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onEditDefinition(sourceDef)}
                aria-label="Edit station source"
                title="Edit station source"
                className="p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="station-label-input"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Station Label
            </label>
            <label className="inline-flex items-center gap-1.5 shrink-0 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={station.optional === true}
                onChange={(event) => onUpdateStation(station.id, { optional: event.target.checked })}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
              />
              Optional
            </label>
          </div>
          <input
            id="station-label-input"
            type="text"
            value={station.label}
            onChange={(e) => onUpdateStation(station.id, { label: e.target.value })}
            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
          />
        </div>

        <div>
          <label
            htmlFor="station-notes-input"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Station Run Instructions (optional)
          </label>
          <textarea
            id="station-notes-input"
            rows={3}
            value={station.notes || ''}
            onChange={(e) => onUpdateStation(station.id, { notes: e.target.value })}
            placeholder="Override instructions or expected output artifacts for this station..."
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
          />
          {workflowVariables.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="text-[10.5px] text-slate-400 dark:text-slate-500 mr-0.5">
                Insert variable:
              </span>
              {workflowVariables.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    const curr = station.notes || '';
                    const sep = curr && !curr.endsWith(' ') ? ' ' : '';
                    onUpdateStation(station.id, {
                      notes: `${curr}${sep}{{${v.key}}}`,
                    });
                  }}
                  className="px-1.5 py-0.5 font-mono text-[10.5px] bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 rounded transition-colors"
                >
                  {`{{${v.key}}}`}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Artifact Contracts */}
      {contract && (
        <div
          data-testid="station-artifact-contracts"
          className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Artifact Contracts
            </h4>
            <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
              {contract.declaredInputs.length} in · {contract.declaredOutputs.length} out
            </span>
          </div>

          {contract.declaredInputs.length === 0 && contract.declaredOutputs.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No inputs or outputs declared.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {contract.declaredInputs.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Required Inputs{' '}
                    {contract.isEntryStation && (
                      <span className="font-normal text-slate-400 dark:text-slate-500">
                        (pipeline entry)
                      </span>
                    )}
                  </div>
                  <ul className="space-y-1">
                    {contract.declaredInputs.map((input) => {
                      const isMissing = contract.missingInputs.includes(input);
                      return (
                        <li
                          key={input}
                          className="flex items-center justify-between gap-2 py-1 px-2 rounded border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            {isMissing ? (
                              <AlertTriangle
                                className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <CheckCircle2
                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
                              {input}
                            </span>
                          </span>
                          <span
                            className={`text-[10.5px] font-medium whitespace-nowrap ${
                              isMissing
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isMissing ? 'Missing upstream' : 'Satisfied'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {contract.declaredOutputs.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Declared Outputs
                  </div>
                  <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-2 gap-y-1">
                    {contract.declaredOutputs.map((out, i) => (
                      <span key={out} className="inline-flex items-center gap-1.5">
                        {i > 0 && (
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <span>{out}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Station Agents */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            Assigned AI Agents
          </h4>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
            {harnessLabel} · {station.agentIds.length} assigned
          </span>
        </div>
        {station.agentIds.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            No AI agents assigned directly to this station. Assign agents from the library.
          </p>
        ) : (
          <div className="space-y-1.5">
            {station.agentIds.map((id) => {
              const definition = defMap.get(id);
              const agent = definition?.kind === 'agent' ? definition : undefined;
              if (!agent) {
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                  >
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Unavailable AI agent ({id})
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveFromStation(station.id, id, 'agent')}
                      aria-label={`Remove unavailable AI agent ${id}`}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              }
              return (
                <div key={id} className="relative">
                  <button
                    type="button"
                    data-testid={`inspect-station-agent-${agent.id}`}
                    onClick={() => onEditDefinition(agent, { previewOnly: true })}
                    title={`Preview ${agent.name}`}
                    className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 pr-10 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                        {agent.name}
                      </span>
                      {agent.description && (
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                          {agent.description}
                        </span>
                      )}
                      <span className="mt-1 block font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                        agents/{agent.filename}
                      </span>
                    </span>
                    <Eye
                      className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditDefinition(agent)}
                    aria-label={`Edit ${agent.name}`}
                    title={`Edit ${agent.name}`}
                    className="absolute top-2 right-2 p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Station Skills */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            Assigned Skills
          </h4>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
            {harnessLabel} · {station.skillIds.length} assigned
          </span>
        </div>
        {station.skillIds.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            No skills assigned directly to this station. Assign skills from the library.
          </p>
        ) : (
          <div className="space-y-1.5">
            {station.skillIds.map((id) => {
              const definition = defMap.get(id);
              const skill = definition?.kind === 'skill' ? definition : undefined;
              if (!skill) {
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                  >
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Unavailable skill ({id})
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveFromStation(station.id, id, 'skill')}
                      aria-label={`Remove unavailable skill ${id}`}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              }
              return (
                <div key={id} className="relative">
                  <button
                    type="button"
                    data-testid={`inspect-station-skill-${skill.id}`}
                    onClick={() => onEditDefinition(skill, { previewOnly: true })}
                    title={`Preview ${skill.name}`}
                    className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 pr-10 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                        {skill.name}
                      </span>
                      {skill.description && (
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                          {skill.description}
                        </span>
                      )}
                      <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                        skills/{skill.filename}
                        {getSkillAttachedFiles(skill).length > 0 && (
                          <span>
                            {' '}· {getSkillAttachedFiles(skill).length}{' '}
                            {getSkillAttachedFiles(skill).length === 1 ? 'file' : 'files'}
                          </span>
                        )}
                      </span>
                    </span>
                    <Eye
                      className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditDefinition(skill)}
                    aria-label={`Edit ${skill.name}`}
                    title={`Edit ${skill.name}`}
                    className="absolute top-2 right-2 p-1 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Station Attached Files */}
      <div
        data-testid="station-attached-files-section"
        className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Paperclip className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            Attached Files
          </h4>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
            {totalAttachedFileCount} attached
            {skillLinkedFiles.length > 0 ? ` · ${skillLinkedFiles.length} via skills` : ''}
          </span>
        </div>
        {totalAttachedFileCount === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            No files attached to this station. Assign files or skills with attachments from the library.
          </p>
        ) : (
          <div className="space-y-1.5">
            {stationBinaryFileIds.map((id) => {
              const asset = binaryFileMap.get(id);
              if (!asset) {
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                  >
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Unavailable file ({id})
                    </span>
                    {onRemoveBinaryFileFromStation && (
                      <button
                        type="button"
                        onClick={() => onRemoveBinaryFileFromStation(station.id, id)}
                        aria-label={`Remove unavailable file ${id}`}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`inspect-station-file-${asset.id}`}
                  onClick={() => onEditBinaryFile?.(asset)}
                  disabled={!onEditBinaryFile}
                  title={`Inspect ${asset.name}`}
                  className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:hover:border-slate-200 dark:disabled:hover:border-slate-800 disabled:hover:bg-transparent transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                      {asset.name}
                    </span>
                    {asset.description && (
                      <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                        {asset.description}
                      </span>
                    )}
                    <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                      files/{asset.filename} · {formatBinaryFileSize(asset.sizeBytes)}
                    </span>
                  </span>
                  {onEditBinaryFile && (
                    <Eye
                      className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {skillLinkedFiles.map((link) => {
              const key = `skill-file-${link.skill.id}-${link.binaryFileId}`;
              if (link.missing || !link.file) {
                return (
                  <div
                    key={key}
                    data-testid={`inspect-station-skill-file-${link.skill.id}-${link.binaryFileId}`}
                    className="p-2.5 rounded-md border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Unavailable file ({link.binaryFileId})</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-amber-700/80 dark:text-amber-400/80 truncate">
                      via {link.skill.name} · {link.relativePath}
                    </div>
                  </div>
                );
              }
              const asset = link.file;
              return (
                <button
                  key={key}
                  type="button"
                  data-testid={`inspect-station-skill-file-${link.skill.id}-${asset.id}`}
                  onClick={() => onEditBinaryFile?.(asset)}
                  disabled={!onEditBinaryFile}
                  title={`Inspect ${asset.name} (linked via skill ${link.skill.name})`}
                  className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:hover:border-slate-200 dark:disabled:hover:border-slate-800 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                      {asset.name}
                    </span>
                    {asset.description && (
                      <span className="mt-0.5 block text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                        {asset.description}
                      </span>
                    )}
                    <span className="mt-1 block font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      via {link.skill.name} · {link.relativePath} · {formatBinaryFileSize(asset.sizeBytes)}
                    </span>
                  </span>
                  {onEditBinaryFile && (
                    <Eye
                      className="w-3.5 h-3.5 mt-0.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        {onDuplicateStation && (
          <button
            type="button"
            onClick={() => onDuplicateStation(station.id)}
            className="w-full py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors flex items-center justify-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            Duplicate Station
          </button>
        )}
        <button
          type="button"
          onClick={() => onDeleteStation(station.id)}
          className="w-full py-2 px-3 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 rounded-md transition-colors flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          Remove Station from Canvas
        </button>
      </div>
    </div>
  );
}
