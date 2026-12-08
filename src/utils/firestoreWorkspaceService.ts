import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { STARTER_DEFINITIONS } from '../data/starterLibrary';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { partitionCatalogSkills } from '../features/skillCatalog/skillCatalog';
import type {
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline';
import { listBinaryFilesFromApi } from './binaryFileApiClient';
import {
  mergeCatalogWithStarters,
  serializeBinaryFileForFirestore,
  serializeDefinitionForFirestore,
  serializeMcpServerForFirestore,
  serializeWorkflowCollectionForFirestore,
  serializeWorkflowForFirestore,
} from './firestoreSerializer';
import { STARTER_MCP_SERVERS } from './mcpConfig';
import type { SavedWorkflowRecord } from './workspaceStore';

const COLLECTION_QUERY_LIMIT = 200;
const MAX_BATCH_OPS = 400;

export interface PublicCatalogData {
  definitions: MarkdownDefinition[];
  mcpServers: McpServerConfig[];
  binaryFiles: BinaryFileAsset[];
  workflows: SavedWorkflowRecord[];
  workflowCollections: WorkflowCollection[];
  ownerByDefId: Record<string, string>;
  ownerByMcpId: Record<string, string>;
  ownerByBinaryFileId: Record<string, string>;
  ownerByWorkflowId: Record<string, string>;
  ownerByCollectionId: Record<string, string>;
  remoteCounts: {
    definitions: number;
    mcpServers: number;
    binaryFiles: number;
    workflows: number;
    collections: number;
  };
}

/**
 * Loads all publicly readable shared definitions, MCP servers, workflows, and
 * workflow collections from Firestore alongside binary files stored in Cloud SQL.
 * Available to every visitor regardless of sign-in state.
 */
export async function loadPublicCatalogFromFirestore(): Promise<PublicCatalogData> {
  let remoteDefinitionDocs: Record<string, unknown>[] = [];
  let remoteMcpServerDocs: Record<string, unknown>[] = [];
  let remoteWorkflowDocs: Record<string, unknown>[] = [];
  let remoteCollectionDocs: Record<string, unknown>[] = [];
  let sqlBinaryFiles: BinaryFileAsset[] = [];
  let sqlBinaryFileOwners: Record<string, string> = {};

  try {
    const snap = await getDocs(
      query(
        collection(db, 'definitions'),
        where('visibility', '==', 'public'),
        limit(COLLECTION_QUERY_LIMIT),
      ),
    );
    remoteDefinitionDocs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'definitions');
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, 'mcpServers'),
        where('visibility', '==', 'public'),
        limit(COLLECTION_QUERY_LIMIT),
      ),
    );
    remoteMcpServerDocs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'mcpServers');
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, 'workflows'),
        where('visibility', '==', 'public'),
        limit(COLLECTION_QUERY_LIMIT),
      ),
    );
    remoteWorkflowDocs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workflows');
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, 'workflowCollections'),
        where('visibility', '==', 'public'),
        limit(COLLECTION_QUERY_LIMIT),
      ),
    );
    remoteCollectionDocs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workflowCollections');
  }

  try {
    const result = await listBinaryFilesFromApi();
    sqlBinaryFiles = result.binaryFiles;
    sqlBinaryFileOwners = result.ownerByBinaryFileId;
  } catch (error) {
    console.warn('Could not load binary files from Cloud SQL API:', error);
  }

  const merged = mergeCatalogWithStarters({
    starterDefinitions: STARTER_DEFINITIONS,
    starterMcpServers: STARTER_MCP_SERVERS,
    remoteDefinitionDocs,
    remoteMcpServerDocs,
    remoteBinaryFileDocs: [],
    remoteWorkflowDocs,
    remoteCollectionDocs,
  });

  const workflowsWithFiles = merged.workflows.map((wf) => ({
    ...wf,
    state: {
      ...wf.state,
      binaryFiles: sqlBinaryFiles,
    },
  }));

  return {
    ...merged,
    binaryFiles: sqlBinaryFiles,
    ownerByBinaryFileId: sqlBinaryFileOwners,
    workflows: workflowsWithFiles,
    remoteCounts: {
      definitions: remoteDefinitionDocs.length,
      mcpServers: remoteMcpServerDocs.length,
      binaryFiles: sqlBinaryFiles.length,
      workflows: remoteWorkflowDocs.length,
      collections: remoteCollectionDocs.length,
    },
  };
}

export async function saveDefinitionToCatalog(
  uid: string,
  def: MarkdownDefinition,
  existsInCatalog: boolean,
): Promise<string> {
  const payload = serializeDefinitionForFirestore(def, uid);
  const path = `definitions/${payload.id}`;
  const ref = doc(db, 'definitions', payload.id);

  if (existsInCatalog) {
    try {
      await updateDoc(ref, {
        kind: payload.kind,
        name: payload.name,
        filename: payload.filename,
        description: payload.description,
        content: payload.content,
        tags: payload.tags,
        inputs: payload.inputs,
        outputs: payload.outputs,
        mandatory: payload.mandatory ?? deleteField(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return payload.id;
}

export async function saveDefinitionsBatchToCatalog(
  uid: string,
  defs: MarkdownDefinition[],
  existingRemoteIds: Set<string>,
): Promise<string[]> {
  if (defs.length === 0) return [];
  const savedIds: string[] = [];

  for (let i = 0; i < defs.length; i += MAX_BATCH_OPS) {
    const chunk = defs.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const def of chunk) {
      const payload = serializeDefinitionForFirestore(def, uid);
      savedIds.push(payload.id);
      const ref = doc(db, 'definitions', payload.id);
      if (existingRemoteIds.has(payload.id)) {
        batch.update(ref, {
          kind: payload.kind,
          name: payload.name,
          filename: payload.filename,
          description: payload.description,
          content: payload.content,
          tags: payload.tags,
          inputs: payload.inputs,
          outputs: payload.outputs,
          mandatory: payload.mandatory ?? deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'definitions');
    }
  }

  return savedIds;
}

export async function saveCatalogSkillsToFirestore(
  uid: string,
  definitions: MarkdownDefinition[],
): Promise<{ saved: MarkdownDefinition[]; skipped: string[] }> {
  const existing = new Map<string, { ownerId: unknown; kind: unknown }>();
  for (let offset = 0; offset < definitions.length; offset += 30) {
    const ids = definitions.slice(offset, offset + 30).map((definition) => definition.id);
    const snapshot = await getDocsFromServer(query(
      collection(db, 'definitions'),
      where('visibility', '==', 'public'),
      // Match stored IDs so missing document references do not trigger visibility checks.
      where('id', 'in', ids),
    )).catch((error: unknown) => {
      handleFirestoreError(error, OperationType.LIST, 'definitions (catalog skill lookup)');
    });
    for (const entry of snapshot.docs) {
      const data = entry.data();
      existing.set(entry.id, { ownerId: data.ownerId, kind: data.kind });
    }
  }
  const { saved, skipped, existingIds } = partitionCatalogSkills(definitions, existing, uid);
  await saveDefinitionsBatchToCatalog(uid, saved, existingIds);
  return { saved, skipped };
}

export async function deleteDefinitionFromCatalog(defId: string): Promise<void> {
  const path = `definitions/${defId}`;
  try {
    await deleteDoc(doc(db, 'definitions', defId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMcpServerToCatalog(
  uid: string,
  server: McpServerConfig,
  existsInCatalog: boolean,
): Promise<string> {
  const payload = serializeMcpServerForFirestore(server, uid);
  const path = `mcpServers/${payload.id}`;
  const ref = doc(db, 'mcpServers', payload.id);

  if (existsInCatalog) {
    try {
      await updateDoc(ref, {
        key: payload.key,
        name: payload.name,
        description: payload.description,
        opencodeJson: payload.opencodeJson,
        githubJson: payload.githubJson,
        tags: payload.tags,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return payload.id;
}

export async function deleteMcpServerFromCatalog(serverId: string): Promise<void> {
  const path = `mcpServers/${serverId}`;
  try {
    await deleteDoc(doc(db, 'mcpServers', serverId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveWorkflowToCatalog(
  uid: string,
  record: SavedWorkflowRecord,
  existsInCatalog: boolean,
): Promise<string> {
  const payload = serializeWorkflowForFirestore(record, uid);
  const path = `workflows/${payload.id}`;
  const ref = doc(db, 'workflows', payload.id);

  if (existsInCatalog) {
    try {
      await updateDoc(ref, {
        title: payload.title,
        slug: payload.slug,
        description: payload.description,
        executionNotes: payload.executionNotes,
        targetHarness: payload.targetHarness,
        globalAgentIds: payload.globalAgentIds,
        globalSkillIds: payload.globalSkillIds,
        globalBinaryFileIds: payload.globalBinaryFileIds,
        mcpServerIds: payload.mcpServerIds,
        workflowTemplateId: payload.workflowTemplateId,
        workflowPolicyIds: payload.workflowPolicyIds,
        inlineDefinitions: payload.inlineDefinitions,
        variables: payload.variables,
        networkPolicyJson: payload.networkPolicyJson ?? deleteField(),
        stations: payload.stations,
        edges: payload.edges,
        clientUpdatedAt: payload.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return payload.id;
}

export async function deleteWorkflowFromCatalog(workflowId: string): Promise<void> {
  const path = `workflows/${workflowId}`;
  try {
    await deleteDoc(doc(db, 'workflows', workflowId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveBinaryFileToCatalog(
  uid: string,
  asset: BinaryFileAsset,
  existsInCatalog: boolean,
): Promise<string> {
  const payload = serializeBinaryFileForFirestore(asset, uid);
  const path = `binaryFiles/${payload.id}`;
  const ref = doc(db, 'binaryFiles', payload.id);

  if (existsInCatalog) {
    try {
      await updateDoc(ref, {
        name: payload.name,
        description: payload.description,
        tags: payload.tags,
        clientUpdatedAt: payload.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return payload.id;
}

export async function deleteBinaryFileFromCatalog(fileId: string): Promise<void> {
  const path = `binaryFiles/${fileId}`;
  try {
    await deleteDoc(doc(db, 'binaryFiles', fileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveWorkflowCollectionToCatalog(
  uid: string,
  collectionItem: WorkflowCollection,
  existsInCatalog: boolean,
): Promise<string> {
  const payload = serializeWorkflowCollectionForFirestore(collectionItem, uid);
  const path = `workflowCollections/${payload.id}`;
  const ref = doc(db, 'workflowCollections', payload.id);

  if (existsInCatalog) {
    try {
      await updateDoc(ref, {
        name: payload.name,
        slug: payload.slug,
        description: payload.description,
        workflowIds: payload.workflowIds,
        extraMcpServerIds: payload.extraMcpServerIds,
        extraSkillIds: payload.extraSkillIds,
        preferredHarness: payload.preferredHarness,
        clientUpdatedAt: payload.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return payload.id;
}

export async function deleteWorkflowCollectionFromCatalog(collectionId: string): Promise<void> {
  const path = `workflowCollections/${collectionId}`;
  try {
    await deleteDoc(doc(db, 'workflowCollections', collectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
