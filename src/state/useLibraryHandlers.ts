import { useCallback, useState, type MutableRefObject } from 'react';
import type { BinaryFileUploadSubmit } from '../components/BinaryFileModal';
import type {
  BinaryFileAsset,
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  PipelineState,
  SkillAttachedFile,
} from '../types/pipeline';
import { deriveBinaryDisplayName, validateBinaryFileUpload } from '../utils/binaryFiles';
import {
  attachDroppedBinaryFiles,
  uploadDroppedBinaryFiles,
  type BinaryFileDropTarget,
} from '../utils/droppedBinaryFiles';
import { validateDefinitionFrontmatter } from '../utils/frontmatterValidator';
import { parseMarkdownDefinition } from '../utils/markdownParser';
import { sanitizeSkillAttachedFiles } from '../utils/skillAttachments';
import { pruneCanvasAnnotations } from '../utils/canvasAnnotations';
import { parseSkillUploadFiles } from '../utils/skillPackageUpload';
import {
  analyzeStationUpload,
  needsStationFrontmatterReview,
} from '../utils/stationFrontmatter';
import { applyMandatoryWorkflowPolicies, getWorkflowPolicyIds } from '../utils/workflowPolicies';
import type { ActiveModal } from './uiReducer';
import type { CatalogFileUpload } from '../features/skillCatalog/skillFiles';

export interface UseLibraryHandlersDeps {
  state: PipelineState;
  activeWorkflowId: string;
  selectedStation: CanvasStation | null;
  dropContextRef: MutableRefObject<{ workflowId: string; stations: CanvasStation[] }>;
  canContribute: boolean;
  canEditDefinition: (defId: string) => boolean;
  canDeleteDefinition: (defId: string) => boolean;
  canEditMcpServer: (serverId: string) => boolean;
  canDeleteMcpServer: (serverId: string) => boolean;
  canEditBinaryFile: (fileId: string) => boolean;
  canDeleteBinaryFile: (fileId: string) => boolean;
  persistDefinition: (def: MarkdownDefinition) => Promise<boolean>;
  persistDefinitionsBatch: (defs: MarkdownDefinition[]) => Promise<boolean>;
  persistCatalogSkills: (
    defs: MarkdownDefinition[],
    files: CatalogFileUpload[],
  ) => Promise<{ saved: MarkdownDefinition[]; skipped: string[]; files: BinaryFileAsset[] } | null>;
  removeDefinition: (defId: string) => Promise<boolean>;
  persistMcpServer: (server: McpServerConfig) => Promise<boolean>;
  removeMcpServer: (serverId: string) => Promise<boolean>;
  uploadAndPersistBinaryFile: (
    input: { file: File; name: string; description: string; tags: string[] },
    onError?: (message: string) => void,
  ) => Promise<BinaryFileAsset | null>;
  persistBinaryFileMetadata: (
    asset: BinaryFileAsset,
    replacementFile?: File | null,
  ) => Promise<BinaryFileAsset | null>;
  removeBinaryFile: (asset: BinaryFileAsset) => Promise<boolean>;
  commitState: (updater: (prev: PipelineState) => PipelineState, label: string) => void;
  openModal: (modal: Exclude<ActiveModal, null>) => void;
  closeModal: () => void;
  showNotice: (message: string) => void;
  onDefinitionDeleted?: (defId: string) => void;
}

export function useLibraryHandlers(deps: UseLibraryHandlersDeps) {
  const {
    state,
    activeWorkflowId,
    selectedStation,
    dropContextRef,
    canContribute,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    persistDefinition,
    persistDefinitionsBatch,
    persistCatalogSkills,
    removeDefinition,
    persistMcpServer,
    removeMcpServer,
    uploadAndPersistBinaryFile,
    persistBinaryFileMetadata,
    removeBinaryFile,
    commitState,
    openModal,
    closeModal,
    showNotice,
    onDefinitionDeleted,
  } = deps;

  const [skillUploadError, setSkillUploadError] = useState<string | null>(null);
  const clearSkillUploadError = useCallback(() => setSkillUploadError(null), []);

  const handleCommitStationUploads = useCallback(
    (definitions: MarkdownDefinition[]) => {
      if (!canContribute) {
        showNotice('Sign in as admin to upload stations to the shared database.');
        closeModal();
        return;
      }
      if (definitions.length === 0) {
        closeModal();
        return;
      }

      void persistDefinitionsBatch(definitions).then((saved) => {
        if (!saved) return;
        commitState(
          (prev) => ({
            ...prev,
            definitions: [...definitions, ...prev.definitions],
          }),
          definitions.length === 1
            ? `Upload ${definitions[0].name}`
            : `Upload ${definitions.length} stations`,
        );
        closeModal();
        showNotice(
          definitions.length === 1
            ? `Uploaded ${definitions[0].name} to shared database`
            : `Uploaded ${definitions.length} stations to shared database`,
        );
      });
    },
    [canContribute, persistDefinitionsBatch, commitState, closeModal, showNotice],
  );

  const handleImportCatalogSkills = useCallback(
    async (definitions: MarkdownDefinition[], files: CatalogFileUpload[]) => {
      const result = await persistCatalogSkills(definitions, files);
      if (!result) return null;
      if (result.saved.length > 0) {
        commitState((prev) => {
          const ids = new Set(result.saved.map((definition) => definition.id));
          const fileIds = new Set(result.files.map((file) => file.id));
          return {
            ...prev,
            definitions: [
              ...result.saved,
              ...prev.definitions.filter((definition) => !ids.has(definition.id)),
            ],
            binaryFiles: [...result.files, ...(prev.binaryFiles ?? []).filter((file) => !fileIds.has(file.id))],
          };
        }, `Import ${result.saved.length} catalog skills`);
      }
      return { saved: result.saved.length, skipped: result.skipped, files: result.files.length };
    },
    [persistCatalogSkills, commitState],
  );

  const handleUploadFiles = useCallback(
    async (files: FileList | File[], forcedKind: DefinitionKind) => {
      const list = Array.from(files);

      if (forcedKind === 'skill') {
        setSkillUploadError(null);
        if (list.length === 0) {
          if (!canContribute) {
            showNotice(
              'Sign in as admin to upload new stations, AI agents, skills, or workflow policies.',
            );
          }
          return;
        }

        const parsedUpload = await parseSkillUploadFiles(list);
        if (!parsedUpload.ok) {
          setSkillUploadError(parsedUpload.error);
          showNotice(parsedUpload.error);
          return;
        }

        if (!canContribute) {
          showNotice(
            'Sign in as admin to upload new stations, AI agents, skills, or workflow policies.',
          );
          return;
        }

        if (parsedUpload.mode === 'batch-markdown') {
          const imported: MarkdownDefinition[] = [];
          let validationIssueCount = 0;

          for (const entry of parsedUpload.skillFiles) {
            const parsed = parseMarkdownDefinition(
              entry.filename,
              entry.content,
              'skill',
              undefined,
              'skill',
            );
            const report = validateDefinitionFrontmatter('skill', parsed.content);
            if (report.hasErrors) {
              validationIssueCount += 1;
            }
            imported.push(parsed);
          }

          const saved = await persistDefinitionsBatch(imported);
          if (!saved) return;

          commitState(
            (prev) => ({
              ...prev,
              definitions: [...imported, ...prev.definitions],
            }),
            imported.length === 1
              ? `Upload ${imported[0].name}`
              : `Upload ${imported.length} skills`,
          );

          const baseMessage =
            imported.length === 1
              ? `Uploaded ${imported[0].name} to shared database`
              : `Uploaded ${imported.length} skill definitions to shared database`;

          showNotice(
            validationIssueCount > 0
              ? `${baseMessage} (${validationIssueCount} with frontmatter validation issues — click Edit to review)`
              : baseMessage,
          );
          return;
        }

        if (parsedUpload.attachments.length > 0) {
          showNotice(
            `Uploading skill with ${parsedUpload.attachments.length} attached file${parsedUpload.attachments.length === 1 ? '' : 's'}...`,
          );
        }

        const uploadedAssets: BinaryFileAsset[] = [];
        const attachedEntries: SkillAttachedFile[] = [];

        for (const attachment of parsedUpload.attachments) {
          let uploadErr: string | null = null;
          const bytesCopy = new Uint8Array(attachment.bytes.byteLength);
          bytesCopy.set(attachment.bytes);
          const fileObj = new File([bytesCopy], attachment.filename, {
            type: attachment.mimeType,
          });
          const created = await uploadAndPersistBinaryFile(
            {
              file: fileObj,
              name: deriveBinaryDisplayName(attachment.filename),
              description: '',
              tags: [],
            },
            (message) => {
              uploadErr = message;
            },
          );
          if (!created) {
            if (uploadedAssets.length > 0) {
              commitState(
                (prev) => ({
                  ...prev,
                  binaryFiles: [
                    ...uploadedAssets,
                    ...(prev.binaryFiles || []).filter(
                      (existing) => !uploadedAssets.some((u) => u.id === existing.id),
                    ),
                  ],
                }),
                `Upload ${uploadedAssets.length} file${uploadedAssets.length === 1 ? '' : 's'}`,
              );
            }
            const errMsg =
              uploadErr ||
              `Failed to upload attached file "${attachment.relativePath}". Skill upload cancelled.`;
            setSkillUploadError(errMsg);
            showNotice(errMsg);
            return;
          }
          uploadedAssets.push(created);
          attachedEntries.push({
            binaryFileId: created.id,
            relativePath: attachment.relativePath,
          });
        }

        const parsedSkill = parseMarkdownDefinition(
          parsedUpload.skillFile.filename,
          parsedUpload.skillFile.content,
          'skill',
          undefined,
          'skill',
        );
        const sanitizedAttachments = sanitizeSkillAttachedFiles(attachedEntries);
        const skillDef: MarkdownDefinition = {
          ...parsedSkill,
          ...(sanitizedAttachments.length > 0 ? { attachedFiles: sanitizedAttachments } : {}),
        };

        const saved = await persistDefinition(skillDef);
        if (!saved) {
          if (uploadedAssets.length > 0) {
            commitState(
              (prev) => ({
                ...prev,
                binaryFiles: [
                  ...uploadedAssets,
                  ...(prev.binaryFiles || []).filter(
                    (existing) => !uploadedAssets.some((u) => u.id === existing.id),
                  ),
                ],
              }),
              `Upload ${uploadedAssets.length} file${uploadedAssets.length === 1 ? '' : 's'}`,
            );
          }
          const errMsg = `Could not save skill "${skillDef.name}" to the shared database.`;
          setSkillUploadError(errMsg);
          showNotice(errMsg);
          return;
        }

        commitState(
          (prev) => ({
            ...prev,
            binaryFiles: [
              ...uploadedAssets,
              ...(prev.binaryFiles || []).filter(
                (existing) => !uploadedAssets.some((u) => u.id === existing.id),
              ),
            ],
            definitions: [skillDef, ...prev.definitions],
          }),
          `Upload ${skillDef.name}`,
        );

        const report = validateDefinitionFrontmatter('skill', skillDef.content);
        const fileSummary =
          sanitizedAttachments.length > 0
            ? ` with ${sanitizedAttachments.length} attached file${sanitizedAttachments.length === 1 ? '' : 's'}`
            : '';
        showNotice(
          report.hasErrors
            ? `Uploaded ${skillDef.name}${fileSummary} (frontmatter validation issues — click Edit to review)`
            : `Uploaded ${skillDef.name}${fileSummary}`,
        );
        return;
      }

      if (!canContribute) {
        showNotice(
          'Sign in as admin to upload new stations, AI agents, skills, or workflow policies.',
        );
        return;
      }

      if (forcedKind === 'station') {
        const drafts = [];
        for (const file of list) {
          try {
            const text = await file.text();
            if (!text.trim()) continue;
            drafts.push(analyzeStationUpload(file.name, text));
          } catch {
            // skip unreadable file
          }
        }

        if (drafts.length === 0) {
          showNotice('No valid markdown files were found to import.');
          return;
        }

        if (needsStationFrontmatterReview(drafts)) {
          openModal({ type: 'station-upload-review', drafts });
          return;
        }

        const completeStations = drafts.map((draft) =>
          parseMarkdownDefinition(
            draft.filename,
            draft.rawContent,
            'station',
            undefined,
            'station',
          ),
        );

        const saved = await persistDefinitionsBatch(completeStations);
        if (!saved) return;

        commitState(
          (prev) => ({
            ...prev,
            definitions: [...completeStations, ...prev.definitions],
          }),
          completeStations.length === 1
            ? `Upload ${completeStations[0].name}`
            : `Upload ${completeStations.length} stations`,
        );

        showNotice(
          completeStations.length === 1
            ? `Uploaded ${completeStations[0].name} to shared database`
            : `Uploaded ${completeStations.length} stations to shared database`,
        );
        return;
      }

      const imported: MarkdownDefinition[] = [];
      let validationIssueCount = 0;

      for (const file of list) {
        try {
          const text = await file.text();
          if (!text.trim()) continue;
          const parsed = parseMarkdownDefinition(
            file.name,
            text,
            forcedKind,
            undefined,
            forcedKind,
          );
          if (parsed.kind === 'skill' || parsed.kind === 'agent') {
            const report = validateDefinitionFrontmatter(parsed.kind, parsed.content);
            if (report.hasErrors) {
              validationIssueCount += 1;
            }
          }
          imported.push(parsed);
        } catch {
          // skip unreadable file
        }
      }

      if (imported.length === 0) {
        showNotice('No valid markdown files were found to import.');
        return;
      }

      const saved = await persistDefinitionsBatch(imported);
      if (!saved) return;

      commitState(
        (prev) => ({
          ...prev,
          definitions: [...imported, ...prev.definitions],
        }),
        imported.length === 1
          ? `Upload ${imported[0].name}`
          : `Upload ${imported.length} files`,
      );

      const baseMessage =
        imported.length === 1
          ? `Uploaded ${imported[0].name} to shared database`
          : `Uploaded ${imported.length} ${forcedKind} definitions to shared database`;

      showNotice(
        validationIssueCount > 0
          ? `${baseMessage} (${validationIssueCount} with frontmatter validation issues — click Edit to review)`
          : baseMessage,
      );
    },
    [
      canContribute,
      persistDefinition,
      persistDefinitionsBatch,
      uploadAndPersistBinaryFile,
      commitState,
      openModal,
      showNotice,
    ],
  );

  const handleSaveDefinition = useCallback(
    async (
      def: MarkdownDefinition,
      isNew: boolean,
      options?: { keepModalOpen?: boolean },
    ): Promise<boolean> => {
      if (!canContribute || (!isNew && !canEditDefinition(def.id))) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to save or edit shared library definitions.'
            : 'Only the original contributor can edit this shared definition.',
        );
        return false;
      }

      const saved = await persistDefinition(def);
      if (!saved) return false;
      commitState(
        (prev) => {
          const exists = prev.definitions.some((d) => d.id === def.id);
          const definitions = exists
            ? prev.definitions.map((d) => (d.id === def.id ? def : d))
            : [def, ...prev.definitions];
          return applyMandatoryWorkflowPolicies({ ...prev, definitions });
        },
        isNew ? `Add ${def.name}` : `Edit ${def.name}`,
      );
      if (!options?.keepModalOpen) {
        closeModal();
      }
      showNotice(
        isNew
          ? `Saved ${def.name} to shared database`
          : `Updated ${def.name} in shared database`,
      );
      return true;
    },
    [canContribute, canEditDefinition, persistDefinition, commitState, closeModal, showNotice],
  );

  const handleDeleteDefinition = useCallback(
    (defId: string) => {
      if (!canDeleteDefinition(defId)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to delete shared library definitions.'
            : 'Only definitions you uploaded can be deleted from the shared database.',
        );
        return;
      }
      const targetDef = state.definitions.find((d) => d.id === defId);
      void removeDefinition(defId).then((removed) => {
        if (!removed) return;
        commitState(
          (prev) => {
            const stations = prev.stations
              .filter((s) => s.definitionId !== defId)
              .map((s) => ({
                ...s,
                agentIds: s.agentIds.filter((id) => id !== defId),
                skillIds: s.skillIds.filter((id) => id !== defId),
              }));
            const remainingStationIds = new Set(
              stations.map((s) => s.id),
            );
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalAgentIds: prev.workflow.globalAgentIds.filter((id) => id !== defId),
                globalSkillIds: prev.workflow.globalSkillIds.filter((id) => id !== defId),
                workflowTemplateId:
                  prev.workflow.workflowTemplateId === defId
                    ? null
                    : prev.workflow.workflowTemplateId,
                workflowPolicyIds: getWorkflowPolicyIds(prev.workflow, prev.definitions).filter(
                  (id) => id !== defId,
                ),
              },
              definitions: prev.definitions.filter((d) => d.id !== defId),
              stations,
              edges: prev.edges.filter(
                (e) =>
                  remainingStationIds.has(e.sourceId) && remainingStationIds.has(e.targetId),
              ),
              canvasAnnotations: pruneCanvasAnnotations(prev.canvasAnnotations, stations),
            };
          },
          targetDef ? `Delete ${targetDef.name}` : 'Delete definition',
        );
        onDefinitionDeleted?.(defId);
        closeModal();
        showNotice('Deleted definition from shared database');
      });
    },
    [
      canContribute,
      canDeleteDefinition,
      removeDefinition,
      state.definitions,
      commitState,
      onDefinitionDeleted,
      closeModal,
      showNotice,
    ],
  );

  const handleSaveMcpServer = useCallback(
    (server: McpServerConfig, isNew: boolean) => {
      if (!canContribute || (!isNew && !canEditMcpServer(server.id))) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to save or edit shared MCP servers.'
            : 'Only the original contributor can edit this shared MCP server.',
        );
        return;
      }

      void persistMcpServer(server).then((saved) => {
        if (!saved) return;
        commitState(
          (prev) => {
            const currentServers = prev.mcpServers || [];
            const exists = currentServers.some((s) => s.id === server.id);
            const nextServers = exists
              ? currentServers.map((s) => (s.id === server.id ? server : s))
              : [server, ...currentServers];
            return {
              ...prev,
              mcpServers: nextServers,
            };
          },
          isNew ? `Add MCP server ${server.name}` : `Edit MCP server ${server.name}`,
        );
        closeModal();
        showNotice(
          isNew
            ? `Saved MCP server ${server.name} to shared database`
            : `Updated MCP server ${server.name} in shared database`,
        );
      });
    },
    [canContribute, canEditMcpServer, persistMcpServer, commitState, closeModal, showNotice],
  );

  const handleDeleteMcpServer = useCallback(
    (serverId: string) => {
      if (!canDeleteMcpServer(serverId)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to delete shared MCP servers.'
            : 'Only MCP servers you uploaded can be deleted from the shared database.',
        );
        return;
      }
      const target = (state.mcpServers || []).find((s) => s.id === serverId);
      void removeMcpServer(serverId).then((removed) => {
        if (!removed) return;
        commitState(
          (prev) => ({
            ...prev,
            mcpServers: (prev.mcpServers || []).filter((s) => s.id !== serverId),
            workflow: {
              ...prev.workflow,
              mcpServerIds: (prev.workflow.mcpServerIds || []).filter((id) => id !== serverId),
            },
          }),
          target ? `Delete MCP server ${target.name}` : 'Delete MCP server',
        );
        closeModal();
        if (target) {
          showNotice(`Deleted MCP server ${target.name} from shared database`);
        }
      });
    },
    [
      canContribute,
      canDeleteMcpServer,
      removeMcpServer,
      state.mcpServers,
      commitState,
      closeModal,
      showNotice,
    ],
  );

  const handleDropBinaryFiles = useCallback(
    async (files: File[], target: BinaryFileDropTarget | null) => {
      if (!files.length) {
        showNotice('No files were dropped. Drop files rather than folders.');
        return;
      }
      if (!canContribute) {
        showNotice('Sign in as admin to upload files to the public shared library.');
        return;
      }
      for (const file of files) {
        const validation = validateBinaryFileUpload(file);
        if (!validation.valid) {
          showNotice(validation.error);
          return;
        }
      }
      const workflowId = activeWorkflowId;
      showNotice(
        `Uploading ${files.length} file${files.length === 1 ? '' : 's'} to the public library...`,
      );
      const { uploaded, failed } = await uploadDroppedBinaryFiles(files, (file, onFailure) =>
        uploadAndPersistBinaryFile(
          { file, name: deriveBinaryDisplayName(file.name), description: '', tags: [] },
          onFailure,
        ),
      );
      const sameWorkflow = dropContextRef.current.workflowId === workflowId;
      const targetExists =
        !target ||
        target.kind === 'workflow' ||
        dropContextRef.current.stations.some((station) => station.id === target.stationId);
      if (uploaded.length) {
        commitState(
          (prev) =>
            attachDroppedBinaryFiles(prev, uploaded, sameWorkflow && targetExists ? target : null),
          `Upload ${uploaded.length} file${uploaded.length === 1 ? '' : 's'}`,
        );
      }
      const parts: string[] = [];
      if (uploaded.length)
        parts.push(
          `Uploaded ${uploaded.length} file${uploaded.length === 1 ? '' : 's'}${!target ? ' to the library' : sameWorkflow && targetExists ? ' and assigned them' : ' to the library; the original target is no longer active'}`,
        );
      if (failed.length) parts.push(`Failed: ${failed.join('; ')}`);
      showNotice(parts.join('. '));
    },
    [activeWorkflowId, canContribute, commitState, dropContextRef, showNotice, uploadAndPersistBinaryFile],
  );

  const handleUploadBinaryFile = useCallback(
    async (input: BinaryFileUploadSubmit): Promise<boolean> => {
      if (!canContribute) {
        showNotice('Sign in as admin to upload files to the shared library.');
        return false;
      }
      const created = await uploadAndPersistBinaryFile({
        file: input.file,
        name: input.name,
        description: input.description,
        tags: input.tags,
      });
      if (!created) return false;

      const targetStationId =
        input.assignToSelectedStation && selectedStation ? selectedStation.id : null;

      commitState(
        (prev) => {
          const currentFiles = prev.binaryFiles || [];
          const nextFiles = [
            created,
            ...currentFiles.filter((existing) => existing.id !== created.id),
          ];
          const currentGlobal = prev.workflow.globalBinaryFileIds || [];
          const nextGlobal =
            input.assignToWorkflow && !currentGlobal.includes(created.id)
              ? [...currentGlobal, created.id]
              : currentGlobal;
          const nextStations = targetStationId
            ? prev.stations.map((s) => {
                if (s.id !== targetStationId) return s;
                const existingIds = s.binaryFileIds || [];
                if (existingIds.includes(created.id)) return s;
                return { ...s, binaryFileIds: [...existingIds, created.id] };
              })
            : prev.stations;
          return {
            ...prev,
            binaryFiles: nextFiles,
            workflow: {
              ...prev.workflow,
              globalBinaryFileIds: nextGlobal,
            },
            stations: nextStations,
          };
        },
        `Upload file ${created.name}`,
      );

      const assignments: string[] = [];
      if (input.assignToWorkflow) assignments.push('workflow');
      if (targetStationId && selectedStation) assignments.push(selectedStation.label);
      showNotice(
        assignments.length > 0
          ? `Uploaded ${created.name} and attached to ${assignments.join(' & ')}`
          : `Uploaded ${created.name} to shared files`,
      );
      return true;
    },
    [canContribute, uploadAndPersistBinaryFile, selectedStation, commitState, showNotice],
  );

  const handleUploadFileForSkill = useCallback(
    async (file: File): Promise<BinaryFileAsset | null> => {
      if (!canContribute) {
        showNotice('Sign in as admin to upload files to the shared library.');
        return null;
      }
      const validation = validateBinaryFileUpload(file);
      if (!validation.valid) {
        showNotice(validation.error);
        return null;
      }
      const created = await uploadAndPersistBinaryFile({
        file,
        name: deriveBinaryDisplayName(file.name),
        description: '',
        tags: [],
      });
      if (!created) return null;

      commitState(
        (prev) => ({
          ...prev,
          binaryFiles: [
            created,
            ...(prev.binaryFiles || []).filter((existing) => existing.id !== created.id),
          ],
        }),
        `Upload file ${created.name}`,
      );
      showNotice(`Uploaded ${created.name} to shared files`);
      return created;
    },
    [canContribute, uploadAndPersistBinaryFile, commitState, showNotice],
  );

  const handleUpdateBinaryFile = useCallback(
    async (asset: BinaryFileAsset, replacementFile?: File | null): Promise<boolean> => {
      if (!canContribute || !canEditBinaryFile(asset.id)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to edit shared files.'
            : 'Only the contributor who uploaded this file can edit it.',
        );
        return false;
      }
      if (replacementFile) {
        const check = validateBinaryFileUpload({
          name: replacementFile.name,
          size: replacementFile.size,
          type: replacementFile.type,
        });
        if (!check.valid) {
          showNotice(check.error);
          return false;
        }
      }
      const saved = await persistBinaryFileMetadata(asset, replacementFile);
      if (!saved) return false;

      commitState(
        (prev) => ({
          ...prev,
          binaryFiles: (prev.binaryFiles || []).map((f) => (f.id === saved.id ? saved : f)),
        }),
        replacementFile ? `Replace file ${saved.name}` : `Update file ${saved.name}`,
      );
      showNotice(
        replacementFile ? `Updated ${saved.name} (${saved.filename})` : `Updated ${saved.name}`,
      );
      return true;
    },
    [canContribute, canEditBinaryFile, persistBinaryFileMetadata, commitState, showNotice],
  );

  const handleDeleteBinaryFile = useCallback(
    async (asset: BinaryFileAsset): Promise<boolean> => {
      if (!canDeleteBinaryFile(asset.id)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to delete shared files.'
            : 'Only files you uploaded can be deleted from the shared library.',
        );
        return false;
      }
      const removed = await removeBinaryFile(asset);
      if (!removed) return false;

      commitState(
        (prev) => ({
          ...prev,
          binaryFiles: (prev.binaryFiles || []).filter((f) => f.id !== asset.id),
          workflow: {
            ...prev.workflow,
            globalBinaryFileIds: (prev.workflow.globalBinaryFileIds || []).filter(
              (id) => id !== asset.id,
            ),
          },
          stations: prev.stations.map((s) => ({
            ...s,
            binaryFileIds: (s.binaryFileIds || []).filter((id) => id !== asset.id),
          })),
        }),
        `Delete file ${asset.name}`,
      );
      showNotice(`Deleted ${asset.name} from shared library`);
      return true;
    },
    [canContribute, canDeleteBinaryFile, removeBinaryFile, commitState, showNotice],
  );

  return {
    skillUploadError,
    clearSkillUploadError,
    handleCommitStationUploads,
    handleImportCatalogSkills,
    handleUploadFiles,
    handleSaveDefinition,
    handleDeleteDefinition,
    handleSaveMcpServer,
    handleDeleteMcpServer,
    handleDropBinaryFiles,
    handleUploadBinaryFile,
    handleUploadFileForSkill,
    handleUpdateBinaryFile,
    handleDeleteBinaryFile,
  };
}
