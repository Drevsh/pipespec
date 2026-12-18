import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../state/AuthContext';
import type {
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline';
import {
  deleteBinaryFileFromApi,
  replaceBinaryFileInApi,
  updateBinaryFileMetadataInApi,
  uploadBinaryFileToApi,
} from '../utils/binaryFileApiClient';
import {
  deleteDefinitionFromApi,
  deleteMcpServerFromApi,
  deleteWorkflowCollectionFromApi,
  deleteWorkflowFromApi,
  importCatalogSkillsToApi,
  loadPublicCatalogFromApi,
  saveDefinitionsBatchToApi,
  saveDefinitionToApi,
  saveMcpServerToApi,
  saveWorkflowCollectionToApi,
  saveWorkflowToApi,
  type PublicCatalogData,
} from '../utils/catalogApiClient';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';
import type { CatalogFileUpload } from '../features/skillCatalog/skillFiles';
import { evictCachedBinaryFileBlob } from '../utils/binaryFiles';

export type CloudSyncStatus =
  | 'loading'
  | 'ready'
  | 'saving'
  | 'error';

export interface CatalogOwnershipMaps {
  definitions: Record<string, string>;
  mcpServers: Record<string, string>;
  binaryFiles: Record<string, string>;
  workflows: Record<string, string>;
  collections: Record<string, string>;
}

export interface UploadBinaryFileInput {
  file: File;
  name: string;
  description: string;
  tags: string[];
}

export interface PublicCatalogSyncState {
  cloudSyncStatus: CloudSyncStatus;
  cloudError: string | null;
  lastSyncedAt: string | null;
  canContribute: boolean;
  catalogOwners: CatalogOwnershipMaps;
  remoteWorkflows: SavedWorkflowRecord[];
  workflowCollections: WorkflowCollection[];
  canEditDefinition: (defId: string) => boolean;
  canDeleteDefinition: (defId: string) => boolean;
  canEditMcpServer: (serverId: string) => boolean;
  canDeleteMcpServer: (serverId: string) => boolean;
  canEditBinaryFile: (fileId: string) => boolean;
  canDeleteBinaryFile: (fileId: string) => boolean;
  canEditWorkflow: (workflowId: string) => boolean;
  canDeleteWorkflow: (workflowId: string) => boolean;
  canEditCollection: (collectionId: string) => boolean;
  canDeleteCollection: (collectionId: string) => boolean;
  isWorkflowPublished: (workflowId: string) => boolean;
  reloadCatalog: () => Promise<void>;
  fetchFreshCatalog: () => Promise<PublicCatalogData | null>;
  persistDefinition: (def: MarkdownDefinition) => Promise<boolean>;
  persistDefinitionsBatch: (defs: MarkdownDefinition[]) => Promise<boolean>;
  persistCatalogSkills: (defs: MarkdownDefinition[], files: CatalogFileUpload[]) => Promise<{ saved: MarkdownDefinition[]; skipped: string[]; files: BinaryFileAsset[] } | null>;
  removeDefinition: (defId: string) => Promise<boolean>;
  persistMcpServer: (server: McpServerConfig) => Promise<boolean>;
  removeMcpServer: (serverId: string) => Promise<boolean>;
  uploadAndPersistBinaryFile: (input: UploadBinaryFileInput, onFailure?: (message: string) => void) => Promise<BinaryFileAsset | null>;
  persistBinaryFileMetadata: (
    asset: BinaryFileAsset,
    replacementFile?: File | null,
  ) => Promise<BinaryFileAsset | null>;
  removeBinaryFile: (asset: BinaryFileAsset) => Promise<boolean>;
  persistWorkflow: (record: SavedWorkflowRecord) => Promise<boolean>;
  removeWorkflow: (workflowId: string) => Promise<boolean>;
  persistWorkflowCollection: (collectionItem: WorkflowCollection) => Promise<boolean>;
  removeWorkflowCollection: (collectionId: string) => Promise<boolean>;
}

function extractReadableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // plain error string
  }
  return raw;
}

export function useCloudWorkspaceSync(params: {
  onCatalogLoaded: (catalog: PublicCatalogData) => void;
  onNotify: (message: string) => void;
}): PublicCatalogSyncState {
  const { onCatalogLoaded, onNotify } = params;
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const canContribute = user?.uid === 'admin';

  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('loading');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [remoteWorkflows, setRemoteWorkflows] = useState<SavedWorkflowRecord[]>([]);
  const [workflowCollections, setWorkflowCollections] = useState<WorkflowCollection[]>([]);
  const [catalogOwners, setCatalogOwners] = useState<CatalogOwnershipMaps>({
    definitions: {},
    mcpServers: {},
    binaryFiles: {},
    workflows: {},
    collections: {},
  });

  const onCatalogLoadedRef = useRef(onCatalogLoaded);
  const onNotifyRef = useRef(onNotify);
  const ownersRef = useRef(catalogOwners);
  onCatalogLoadedRef.current = onCatalogLoaded;
  onNotifyRef.current = onNotify;
  ownersRef.current = catalogOwners;

  const handleError = useCallback((error: unknown) => {
    const readable = extractReadableError(error);
    setCloudSyncStatus('error');
    setCloudError(readable);
    onNotifyRef.current(`Database sync failed: ${readable}`);
    return readable;
  }, []);

  const fetchCatalog = useCallback(
    async (announce: boolean): Promise<PublicCatalogData | null> => {
      setCloudSyncStatus('loading');
      setCloudError(null);
      try {
        const data = await loadPublicCatalogFromApi();
        setCatalogOwners({
          definitions: data.ownerByDefId,
          mcpServers: data.ownerByMcpId,
          binaryFiles: data.ownerByBinaryFileId,
          workflows: data.ownerByWorkflowId,
          collections: data.ownerByCollectionId,
        });
        setRemoteWorkflows(data.workflows);
        setWorkflowCollections(data.workflowCollections);
        onCatalogLoadedRef.current(data);
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        if (announce) {
          onNotifyRef.current(
            `Refreshed catalog (${data.remoteCounts.collections} collections, ${data.remoteCounts.workflows} workflows, ${data.remoteCounts.definitions} definitions, ${data.remoteCounts.binaryFiles} files)`,
          );
        }
        return data;
      } catch (error) {
        handleError(error);
        return null;
      }
    },
    [handleError],
  );

  // Load shared public catalog on initial mount for ALL visitors (signed in or signed out)
  useEffect(() => {
    void fetchCatalog(false);
  }, [fetchCatalog]);

  const reloadCatalog = useCallback(async () => {
    await fetchCatalog(true);
  }, [fetchCatalog]);

  const fetchFreshCatalog = useCallback(async () => {
    return fetchCatalog(false);
  }, [fetchCatalog]);

  const canEditDefinition = useCallback(
    (defId: string) => {
      if (!canContribute || !uid) return false;
      const owner = catalogOwners.definitions[defId];
      return !owner || owner === uid;
    },
    [canContribute, uid, catalogOwners.definitions],
  );

  const canDeleteDefinition = useCallback(
    (defId: string) => {
      if (!canContribute || !uid) return false;
      return catalogOwners.definitions[defId] === uid;
    },
    [canContribute, uid, catalogOwners.definitions],
  );

  const canEditMcpServer = useCallback(
    (serverId: string) => {
      if (!canContribute || !uid) return false;
      const owner = catalogOwners.mcpServers[serverId];
      return !owner || owner === uid;
    },
    [canContribute, uid, catalogOwners.mcpServers],
  );

  const canDeleteMcpServer = useCallback(
    (serverId: string) => {
      if (!canContribute || !uid) return false;
      return catalogOwners.mcpServers[serverId] === uid;
    },
    [canContribute, uid, catalogOwners.mcpServers],
  );

  const canEditBinaryFile = useCallback(
    (fileId: string) => {
      if (!canContribute || !uid) return false;
      const owner = catalogOwners.binaryFiles[fileId];
      return !owner || owner === uid;
    },
    [canContribute, uid, catalogOwners.binaryFiles],
  );

  const canDeleteBinaryFile = useCallback(
    (fileId: string) => {
      if (!canContribute || !uid) return false;
      return catalogOwners.binaryFiles[fileId] === uid;
    },
    [canContribute, uid, catalogOwners.binaryFiles],
  );

  const canEditWorkflow = useCallback(
    (workflowId: string) => {
      if (!canContribute || !uid) return false;
      const owner = catalogOwners.workflows[workflowId];
      return !owner || owner === uid;
    },
    [canContribute, uid, catalogOwners.workflows],
  );

  const canDeleteWorkflow = useCallback(
    (workflowId: string) => {
      if (!canContribute || !uid) return false;
      return catalogOwners.workflows[workflowId] === uid;
    },
    [canContribute, uid, catalogOwners.workflows],
  );

  const canEditCollection = useCallback(
    (collectionId: string) => {
      if (!canContribute || !uid) return false;
      const owner = catalogOwners.collections[collectionId];
      return !owner || owner === uid;
    },
    [canContribute, uid, catalogOwners.collections],
  );

  const canDeleteCollection = useCallback(
    (collectionId: string) => {
      if (!canContribute || !uid) return false;
      return catalogOwners.collections[collectionId] === uid;
    },
    [canContribute, uid, catalogOwners.collections],
  );

  const isWorkflowPublished = useCallback(
    (workflowId: string) => Boolean(catalogOwners.workflows[workflowId]),
    [catalogOwners.workflows],
  );

  const persistDefinition = useCallback(
    async (def: MarkdownDefinition): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to save or upload library definitions.');
        return false;
      }
      const existingOwner = ownersRef.current.definitions[def.id];
      if (existingOwner && existingOwner !== uid) {
        onNotifyRef.current('Only the original contributor can overwrite this shared item.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const savedId = await saveDefinitionToApi(def, idToken);
        setCatalogOwners((prev) => ({
          ...prev,
          definitions: { ...prev.definitions, [savedId]: uid },
        }));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistDefinitionsBatch = useCallback(
    async (defs: MarkdownDefinition[]): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to upload stations, agents, skills, or policies.');
        return false;
      }
      const blocked = defs.find(
        (d) => ownersRef.current.definitions[d.id] && ownersRef.current.definitions[d.id] !== uid,
      );
      if (blocked) {
        onNotifyRef.current(`Cannot overwrite "${blocked.name}" — owned by another contributor.`);
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const savedIds = await saveDefinitionsBatchToApi(defs, idToken);
        setCatalogOwners((prev) => {
          const nextDefs = { ...prev.definitions };
          for (const id of savedIds) nextDefs[id] = uid;
          return { ...prev, definitions: nextDefs };
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistCatalogSkills = useCallback(
    async (defs: MarkdownDefinition[], files: CatalogFileUpload[]) => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to import skills.');
        return null;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const result = await importCatalogSkillsToApi(defs, idToken, files);
        result.files.forEach((file) => evictCachedBinaryFileBlob(file.id));
        setCatalogOwners((prev) => ({
          ...prev,
          definitions: {
            ...prev.definitions,
            ...Object.fromEntries(result.saved.map((definition) => [definition.id, uid])),
          },
          binaryFiles: {
            ...prev.binaryFiles,
            ...Object.fromEntries(result.files.map((file) => [file.id, uid])),
          },
        }));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return result;
      } catch (error) {
        handleError(error);
        return null;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const removeDefinition = useCallback(
    async (defId: string): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to delete shared library definitions.');
        return false;
      }
      const owner = ownersRef.current.definitions[defId];
      if (!owner) {
        onNotifyRef.current('Built-in starter definitions cannot be removed from the shared library.');
        return false;
      }
      if (owner !== uid) {
        onNotifyRef.current('Only the original contributor can delete this shared definition.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        await deleteDefinitionFromApi(defId, idToken);
        setCatalogOwners((prev) => {
          const nextDefs = { ...prev.definitions };
          delete nextDefs[defId];
          return { ...prev, definitions: nextDefs };
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistMcpServer = useCallback(
    async (server: McpServerConfig): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to save or add MCP server configurations.');
        return false;
      }
      const existingOwner = ownersRef.current.mcpServers[server.id];
      if (existingOwner && existingOwner !== uid) {
        onNotifyRef.current('Only the original contributor can overwrite this shared MCP server.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const savedId = await saveMcpServerToApi(server, idToken);
        setCatalogOwners((prev) => ({
          ...prev,
          mcpServers: { ...prev.mcpServers, [savedId]: uid },
        }));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const removeMcpServer = useCallback(
    async (serverId: string): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to delete shared MCP servers.');
        return false;
      }
      const owner = ownersRef.current.mcpServers[serverId];
      if (!owner) {
        onNotifyRef.current('Built-in starter MCP servers cannot be removed from the shared library.');
        return false;
      }
      if (owner !== uid) {
        onNotifyRef.current('Only the original contributor can delete this shared MCP server.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        await deleteMcpServerFromApi(serverId, idToken);
        setCatalogOwners((prev) => {
          const nextMcp = { ...prev.mcpServers };
          delete nextMcp[serverId];
          return { ...prev, mcpServers: nextMcp };
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const uploadAndPersistBinaryFile = useCallback(
    async (
      input: UploadBinaryFileInput,
      onFailure?: (message: string) => void,
    ): Promise<BinaryFileAsset | null> => {
      if (!canContribute || !uid || !user) {
        const message = 'Sign in as admin to upload files to the shared library.';
        onNotifyRef.current(message);
        onFailure?.(message);
        return null;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const { asset, ownerId } = await uploadBinaryFileToApi({
          file: input.file,
          name: input.name,
          description: input.description,
          tags: input.tags,
          idToken,
        });
        setCatalogOwners((prev) => ({
          ...prev,
          binaryFiles: { ...prev.binaryFiles, [asset.id]: ownerId || uid },
        }));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return asset;
      } catch (error) {
        const message = handleError(error);
        onFailure?.(message);
        return null;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistBinaryFileMetadata = useCallback(
    async (
      asset: BinaryFileAsset,
      replacementFile?: File | null,
    ): Promise<BinaryFileAsset | null> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to update file details.');
        return null;
      }
      const existingOwner = ownersRef.current.binaryFiles[asset.id];
      if (!existingOwner || existingOwner !== uid) {
        onNotifyRef.current('Only the original uploader can edit this file.');
        return null;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const saved = replacementFile
          ? await replaceBinaryFileInApi({ asset, file: replacementFile, idToken })
          : await updateBinaryFileMetadataInApi({ asset, idToken });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return saved;
      } catch (error) {
        handleError(error);
        return null;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const removeBinaryFile = useCallback(
    async (asset: BinaryFileAsset): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to delete shared files.');
        return false;
      }
      const owner = ownersRef.current.binaryFiles[asset.id];
      if (!owner || owner !== uid) {
        onNotifyRef.current('Only the original uploader can delete this file.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        await deleteBinaryFileFromApi({ fileId: asset.id, idToken });
        setCatalogOwners((prev) => {
          const nextFiles = { ...prev.binaryFiles };
          delete nextFiles[asset.id];
          return { ...prev, binaryFiles: nextFiles };
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistWorkflow = useCallback(
    async (record: SavedWorkflowRecord): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to publish workflows to the shared database.');
        return false;
      }
      const existingOwner = ownersRef.current.workflows[record.id];
      if (existingOwner && existingOwner !== uid) {
        onNotifyRef.current('Only the original contributor can update this shared workflow.');
        return false;
      }
      if (
        record.state.workflow.networkPolicy?.destinations.length &&
        !window.confirm('Publishing this workflow makes its network destinations publicly visible. Continue?')
      ) {
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const savedId = await saveWorkflowToApi(record, idToken);
        setCatalogOwners((prev) => ({
          ...prev,
          workflows: { ...prev.workflows, [savedId]: uid },
        }));
        setRemoteWorkflows((prev) => {
          const nextRec = { ...record, id: savedId };
          const exists = prev.some((w) => w.id === savedId);
          return exists
            ? prev.map((w) => (w.id === savedId ? nextRec : w))
            : [nextRec, ...prev];
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const removeWorkflow = useCallback(
    async (workflowId: string): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to delete shared workflows.');
        return false;
      }
      const owner = ownersRef.current.workflows[workflowId];
      if (!owner || owner !== uid) {
        onNotifyRef.current('Only the original contributor can delete this shared workflow.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        await deleteWorkflowFromApi(workflowId, idToken);
        setCatalogOwners((prev) => {
          const nextWf = { ...prev.workflows };
          delete nextWf[workflowId];
          return { ...prev, workflows: nextWf };
        });
        setRemoteWorkflows((prev) => prev.filter((w) => w.id !== workflowId));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const persistWorkflowCollection = useCallback(
    async (collectionItem: WorkflowCollection): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to save workspaces.');
        return false;
      }
      const existingOwner = ownersRef.current.collections[collectionItem.id];
      if (existingOwner && existingOwner !== uid) {
        onNotifyRef.current('Only the original creator can update this workspace.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        const savedId = await saveWorkflowCollectionToApi(collectionItem, idToken);
        setCatalogOwners((prev) => ({
          ...prev,
          collections: { ...prev.collections, [savedId]: uid },
        }));
        setWorkflowCollections((prev) => {
          const nextItem: WorkflowCollection = { ...collectionItem, id: savedId };
          const exists = prev.some((c) => c.id === savedId);
          return exists
            ? prev.map((c) => (c.id === savedId ? nextItem : c))
            : [nextItem, ...prev];
        });
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  const removeWorkflowCollection = useCallback(
    async (collectionId: string): Promise<boolean> => {
      if (!canContribute || !uid || !user) {
        onNotifyRef.current('Sign in as admin to delete workspaces.');
        return false;
      }
      const owner = ownersRef.current.collections[collectionId];
      if (!owner || owner !== uid) {
        onNotifyRef.current('Only the original creator can delete this workspace.');
        return false;
      }
      setCloudSyncStatus('saving');
      setCloudError(null);
      try {
        const idToken = await user.getAccessToken();
        await deleteWorkflowCollectionFromApi(collectionId, idToken);
        setCatalogOwners((prev) => {
          const nextCols = { ...prev.collections };
          delete nextCols[collectionId];
          return { ...prev, collections: nextCols };
        });
        setWorkflowCollections((prev) => prev.filter((c) => c.id !== collectionId));
        setCloudSyncStatus('ready');
        setLastSyncedAt(new Date().toISOString());
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
    [canContribute, uid, user, handleError],
  );

  return {
    cloudSyncStatus,
    cloudError,
    lastSyncedAt,
    canContribute,
    catalogOwners,
    remoteWorkflows,
    workflowCollections,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    canEditWorkflow,
    canDeleteWorkflow,
    canEditCollection,
    canDeleteCollection,
    isWorkflowPublished,
    reloadCatalog,
    fetchFreshCatalog,
    persistDefinition,
    persistDefinitionsBatch,
    persistCatalogSkills,
    removeDefinition,
    persistMcpServer,
    removeMcpServer,
    uploadAndPersistBinaryFile,
    persistBinaryFileMetadata,
    removeBinaryFile,
    persistWorkflow,
    removeWorkflow,
    persistWorkflowCollection,
    removeWorkflowCollection,
  };
}
