import { STARTER_DEFINITIONS } from '../data/starterLibrary';
import type {
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline';
import {
  deserializeDefinitionFromFirestore,
  mergeCatalogWithStarters,
  sanitizeFirestoreId,
} from './catalogSerializer';
import { STARTER_MCP_SERVERS } from './mcpConfig';
import type { SavedWorkflowRecord } from './workspaceStore';
import type { CatalogFileUpload } from '../features/skillCatalog/skillFiles';

const API_BASE = '/api/v1';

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

interface ApiErrorBody {
  error?: string;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as ApiErrorBody;
    if (data && typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // non-JSON response
  }
  return `${fallback} (HTTP ${response.status})`;
}

export interface SyncManifestSnapshot {
  revision: number;
  etag: string;
  generatedAt: string;
  counts: {
    definitions: number;
    mcpServers: number;
    workflows: number;
    workflowCollections: number;
    skillCatalogs: number;
    binaryFiles: number;
  };
}

export async function loadPublicCatalogFromApi(): Promise<PublicCatalogData> {
  const response = await fetch(`${API_BASE}/catalog`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to load shared catalog'));
  }

  const data = (await response.json()) as {
    definitions?: Record<string, unknown>[];
    mcpServers?: Record<string, unknown>[];
    workflows?: Record<string, unknown>[];
    workflowCollections?: Record<string, unknown>[];
    binaryFiles?: Record<string, unknown>[];
  };

  const remoteDefinitionDocs = Array.isArray(data.definitions) ? data.definitions : [];
  const remoteMcpServerDocs = Array.isArray(data.mcpServers) ? data.mcpServers : [];
  const remoteWorkflowDocs = Array.isArray(data.workflows) ? data.workflows : [];
  const remoteCollectionDocs = Array.isArray(data.workflowCollections)
    ? data.workflowCollections
    : [];
  const remoteBinaryFileDocs = Array.isArray(data.binaryFiles) ? data.binaryFiles : [];

  const merged = mergeCatalogWithStarters({
    starterDefinitions: STARTER_DEFINITIONS,
    starterMcpServers: STARTER_MCP_SERVERS,
    remoteDefinitionDocs,
    remoteMcpServerDocs,
    remoteWorkflowDocs,
    remoteBinaryFileDocs,
    remoteCollectionDocs,
  });

  return {
    ...merged,
    remoteCounts: {
      definitions: remoteDefinitionDocs.length,
      mcpServers: remoteMcpServerDocs.length,
      binaryFiles: remoteBinaryFileDocs.length,
      workflows: remoteWorkflowDocs.length,
      collections: remoteCollectionDocs.length,
    },
  };
}

export async function fetchSyncManifestFromApi(): Promise<SyncManifestSnapshot> {
  const response = await fetch(`${API_BASE}/sync/manifest`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to fetch sync manifest'));
  }
  return (await response.json()) as SyncManifestSnapshot;
}

export async function saveDefinitionToApi(
  def: MarkdownDefinition,
  idToken: string,
): Promise<string> {
  const safeId = sanitizeFirestoreId(def.id, def.kind || 'def');
  const response = await fetch(`${API_BASE}/definitions/${encodeURIComponent(safeId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(def),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to save definition'));
  }
  const data = (await response.json()) as { definition?: { id?: string } };
  return data.definition?.id || safeId;
}

export async function saveDefinitionsBatchToApi(
  defs: MarkdownDefinition[],
  idToken: string,
): Promise<string[]> {
  if (defs.length === 0) return [];
  const response = await fetch(`${API_BASE}/definitions/batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({ definitions: defs }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to upload definitions'));
  }
  const data = (await response.json()) as { definitions?: Array<{ id: string }> };
  return Array.isArray(data.definitions) ? data.definitions.map((d) => d.id) : [];
}

export async function importCatalogSkillsToApi(
  defs: MarkdownDefinition[],
  idToken: string,
  files: CatalogFileUpload[] = [],
): Promise<{ saved: MarkdownDefinition[]; skipped: string[]; files: BinaryFileAsset[] }> {
  const response = await fetch(`${API_BASE}/definitions/import-catalog-skills`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({ definitions: defs, files }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to import catalog skills'));
  }
  const data = (await response.json()) as {
    saved?: Record<string, unknown>[];
    skipped?: string[];
    files?: BinaryFileAsset[];
  };
  const saved = (Array.isArray(data.saved) ? data.saved : [])
    .map(deserializeDefinitionFromFirestore)
    .filter((d): d is MarkdownDefinition => d !== null);
  const skipped = Array.isArray(data.skipped) ? data.skipped : [];
  if (!Array.isArray(data.files)) throw new Error('Server did not return the imported supporting files. Restart the server and try again.');
  return { saved, skipped, files: data.files };
}

export async function deleteDefinitionFromApi(
  defId: string,
  idToken: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/definitions/${encodeURIComponent(defId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to delete definition'));
  }
}

export async function saveMcpServerToApi(
  server: McpServerConfig,
  idToken: string,
): Promise<string> {
  const safeId = sanitizeFirestoreId(server.id, 'mcp');
  const response = await fetch(`${API_BASE}/mcp-servers/${encodeURIComponent(safeId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(server),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to save MCP server'));
  }
  const data = (await response.json()) as { mcpServer?: { id?: string } };
  return data.mcpServer?.id || safeId;
}

export async function deleteMcpServerFromApi(
  serverId: string,
  idToken: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/mcp-servers/${encodeURIComponent(serverId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to delete MCP server'));
  }
}

export async function saveWorkflowToApi(
  record: SavedWorkflowRecord,
  idToken: string,
): Promise<string> {
  const safeId = sanitizeFirestoreId(record.id, 'wf');
  const response = await fetch(`${API_BASE}/workflows/${encodeURIComponent(safeId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(record),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to publish workflow'));
  }
  const data = (await response.json()) as { workflow?: { id?: string } };
  return data.workflow?.id || safeId;
}

export async function deleteWorkflowFromApi(
  workflowId: string,
  idToken: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/workflows/${encodeURIComponent(workflowId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to delete workflow'));
  }
}

export async function saveWorkflowCollectionToApi(
  collectionItem: WorkflowCollection,
  idToken: string,
): Promise<string> {
  const safeId = sanitizeFirestoreId(collectionItem.id, 'col');
  const response = await fetch(`${API_BASE}/collections/${encodeURIComponent(safeId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(collectionItem),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to save workflow collection'));
  }
  const data = (await response.json()) as { collection?: { id?: string } };
  return data.collection?.id || safeId;
}

export async function deleteWorkflowCollectionFromApi(
  collectionId: string,
  idToken: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/collections/${encodeURIComponent(collectionId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to delete workflow collection'));
  }
}
