import crypto from 'node:crypto';
import type {
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
} from '../types/pipeline.ts';
import {
  FIRESTORE_LIMITS,
  type SerializedDefinitionData,
  type SerializedMcpServerData,
  type SerializedWorkflowCollectionData,
  type SerializedWorkflowData,
  sanitizeFirestoreId,
  serializeDefinitionForFirestore,
  serializeMcpServerForFirestore,
  serializeWorkflowCollectionForFirestore,
  serializeWorkflowForFirestore,
} from '../utils/catalogSerializer.ts';
import { parseNetworkPolicy } from '../utils/networkPolicy.ts';
import { slugify } from '../utils/markdownParser.ts';
import { sanitizeSkillAttachedFiles } from '../utils/skillAttachments.ts';
import type { SavedWorkflowRecord } from '../utils/workspaceStore.ts';
import { MAX_CATALOG_FILES, MAX_CATALOG_IMPORT_BYTES } from '../features/skillCatalog/skillFiles.ts';
import { MAX_BINARY_FILE_BYTES, sanitizeBinaryFilename } from '../utils/binaryFiles.ts';
import { sanitizeMimeType } from './binaryFileApiHelpers.ts';

export interface ImportedCatalogFile {
  id: string;
  skillId: string;
  path: string;
  filename: string;
  mimeType: string;
  content: Buffer;
}

export function normalizeCatalogFileUploads(
  value: unknown,
  definitions: SerializedDefinitionData[],
): ImportedCatalogFile[] {
  const uploads = value === undefined ? [] : value;
  if (!Array.isArray(uploads) || uploads.length > MAX_CATALOG_FILES) {
    throw new Error('Invalid catalog supporting files list.');
  }
  const expected = new Map(definitions.flatMap((definition) =>
    (definition.attachedFiles ?? []).map((file) => [
      file.binaryFileId, { skillId: definition.id, path: file.relativePath },
    ] as const)));
  const seen = new Set<string>();
  let totalBytes = definitions.reduce((total, definition) => total + Buffer.byteLength(definition.content), 0);
  const files = uploads.map((item: unknown) => {
    if (!item || typeof item !== 'object' ||
      !('id' in item) || typeof item.id !== 'string' || seen.has(item.id) ||
      !('skillId' in item) || !('path' in item) ||
      !('contentBase64' in item) || typeof item.contentBase64 !== 'string' ||
      item.contentBase64.length > Math.ceil(MAX_BINARY_FILE_BYTES / 3) * 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.contentBase64)) {
      throw new Error('Invalid catalog supporting file content or ID.');
    }
    const reference = expected.get(item.id);
    if (!reference?.path || reference.skillId !== item.skillId || reference.path !== item.path) {
      throw new Error('Invalid catalog supporting file assignment.');
    }
    const content = Buffer.from(item.contentBase64, 'base64');
    totalBytes += content.byteLength;
    if (content.byteLength > MAX_BINARY_FILE_BYTES || totalBytes > MAX_CATALOG_IMPORT_BYTES) {
      throw new Error('Invalid catalog import size: maximum 10 MB per file and 20 MB total.');
    }
    seen.add(item.id);
    return {
      id: item.id, skillId: reference.skillId, path: reference.path,
      filename: sanitizeBinaryFilename(reference.path),
      mimeType: sanitizeMimeType('mimeType' in item ? item.mimeType : undefined),
      content,
    };
  });
  if (seen.size !== expected.size || totalBytes > MAX_CATALOG_IMPORT_BYTES) {
    throw new Error('Invalid catalog import: supporting files are missing or exceed the total size limit.');
  }
  return files;
}

export const SYNC_RESOURCE_TYPES = [
  'definition',
  'mcp_server',
  'workflow',
  'workflow_collection',
  'skill_catalog',
  'binary_file',
] as const;
export type SyncResourceType = (typeof SYNC_RESOURCE_TYPES)[number];

export type SyncAction = 'upsert' | 'delete';

export const VALID_EXPORT_HARNESSES: readonly ExportHarnessPreset[] = [
  'opencode',
  'github-copilot',
  'claude-code',
  'generic',
];

export const VALID_DEFINITION_KINDS: readonly DefinitionKind[] = [
  'station',
  'agent',
  'skill',
  'workflow',
];

export interface ManifestHashItem {
  resourceType: SyncResourceType;
  id: string;
  contentHash: string;
}

/**
 * Deterministic canonical JSON stringification (object keys sorted recursively)
 * so SHA-256 content hashes never churn due to JS object property insertion order.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
}

export function computeContentHash(payload: unknown): string {
  return crypto.createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

export function buildManifestEtag(
  revision: number,
  items: readonly ManifestHashItem[],
): string {
  const sorted = [...items]
    .map((item) => `${item.resourceType}:${item.id}:${item.contentHash}`)
    .sort();
  const digest = crypto
    .createHash('sha256')
    .update(`r${revision}\n${sorted.join('\n')}`, 'utf8')
    .digest('hex')
    .slice(0, 16);
  return `"v1-r${revision}-${digest}"`;
}

export function matchesIfNoneMatch(
  headerValue: string | string[] | undefined,
  currentEtag: string,
): boolean {
  if (!headerValue) return false;
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  const normalizedTarget = stripWeakPrefix(currentEtag.trim());
  const candidates = raw.split(',');
  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    if (trimmed === '*') return true;
    if (stripWeakPrefix(trimmed) === normalizedTarget) {
      return true;
    }
  }
  return false;
}

function stripWeakPrefix(etag: string): string {
  return etag.startsWith('W/') || etag.startsWith('w/') ? etag.slice(2).trim() : etag;
}

export function isValidCatalogResourceId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= FIRESTORE_LIMITS.maxIdLength &&
    FIRESTORE_LIMITS.idPattern.test(id)
  );
}

export function parseExportHarnessParam(
  raw: unknown,
  fallback: ExportHarnessPreset = 'opencode',
): ExportHarnessPreset {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (VALID_EXPORT_HARNESSES.includes(trimmed as ExportHarnessPreset)) {
    return trimmed as ExportHarnessPreset;
  }
  return fallback;
}

export function parseSinceRevision(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

export function parseSyncLimit(raw: unknown, defaultLimit = 200, maxLimit = 1000): number {
  if (raw === undefined || raw === null || raw === '') return defaultLimit;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultLimit;
  return Math.min(Math.floor(parsed), maxLimit);
}

export function parseUpdatedAfter(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export function normalizeDefinitionWriteInput(
  body: Record<string, unknown>,
  ownerId: string,
  forcedId?: string,
): SerializedDefinitionData {
  const kind = VALID_DEFINITION_KINDS.includes(body.kind as DefinitionKind)
    ? (body.kind as DefinitionKind)
    : 'skill';
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!rawName) {
    throw new Error('Definition "name" is required.');
  }
  const rawId =
    forcedId ??
    (typeof body.id === 'string' && body.id.trim()
      ? body.id.trim()
      : `${kind}-${slugify(rawName)}-${crypto.randomBytes(3).toString('hex')}`);

  const def: MarkdownDefinition = {
    id: sanitizeFirestoreId(rawId, kind),
    kind,
    name: rawName,
    filename:
      typeof body.filename === 'string' && body.filename.trim()
        ? body.filename.trim()
        : `${slugify(rawName)}.md`,
    description: typeof body.description === 'string' ? body.description : '',
    content: typeof body.content === 'string' ? body.content : '',
    tags: Array.isArray(body.tags) ? (body.tags as string[]) : [],
    inputs: Array.isArray(body.inputs) ? (body.inputs as string[]) : undefined,
    outputs: Array.isArray(body.outputs) ? (body.outputs as string[]) : undefined,
    mandatory: kind === 'workflow' ? body.mandatory === true : undefined,
    attachedFiles:
      kind === 'skill' && Array.isArray(body.attachedFiles)
        ? sanitizeSkillAttachedFiles(body.attachedFiles)
        : undefined,
  };

  return serializeDefinitionForFirestore(def, ownerId);
}

export function normalizeMcpServerWriteInput(
  body: Record<string, unknown>,
  ownerId: string,
  forcedId?: string,
): SerializedMcpServerData {
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  const rawKey = typeof body.key === 'string' ? body.key.trim() : '';
  if (!rawName && !rawKey) {
    throw new Error('MCP server "name" or "key" is required.');
  }
  const rawId =
    forcedId ??
    (typeof body.id === 'string' && body.id.trim()
      ? body.id.trim()
      : `mcp-${slugify(rawKey || rawName)}-${crypto.randomBytes(3).toString('hex')}`);

  const server: McpServerConfig = {
    id: sanitizeFirestoreId(rawId, 'mcp'),
    key: rawKey || slugify(rawName),
    name: rawName || rawKey,
    description: typeof body.description === 'string' ? body.description : '',
    opencodeJson: typeof body.opencodeJson === 'string' ? body.opencodeJson : undefined,
    githubJson: typeof body.githubJson === 'string' ? body.githubJson : undefined,
    tags: Array.isArray(body.tags) ? (body.tags as string[]) : undefined,
  };

  return serializeMcpServerForFirestore(server, ownerId);
}

/**
 * Accepts either the web app's `SavedWorkflowRecord` payload (`{ id, updatedAt, state: { workflow, stations, edges, definitions } }`)
 * or a flat REST API payload (`{ id?, title, slug?, description?, stations?, edges?, ... }`).
 */
export function normalizeWorkflowWriteInput(
  body: Record<string, unknown>,
  ownerId: string,
  forcedId?: string,
): SerializedWorkflowData {
  const nestedState =
    body.state && typeof body.state === 'object'
      ? (body.state as Record<string, unknown>)
      : null;

  let record: SavedWorkflowRecord;

  if (nestedState && nestedState.workflow && typeof nestedState.workflow === 'object') {
    const wf = nestedState.workflow as Record<string, unknown>;
    const rawId =
      forcedId ??
      (typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `wf-${slugify(String(wf.title || 'pipeline'))}-${crypto.randomBytes(3).toString('hex')}`);
    record = {
      id: sanitizeFirestoreId(rawId, 'wf'),
      updatedAt:
        typeof body.updatedAt === 'string' && body.updatedAt.trim()
          ? body.updatedAt.trim()
          : new Date().toISOString(),
      state: {
        workflow: wf as unknown as SavedWorkflowRecord['state']['workflow'],
        definitions: Array.isArray(nestedState.definitions)
          ? (nestedState.definitions as MarkdownDefinition[])
          : [],
        mcpServers: Array.isArray(nestedState.mcpServers)
          ? (nestedState.mcpServers as McpServerConfig[])
          : [],
        binaryFiles: [],
        stations: Array.isArray(nestedState.stations)
          ? (nestedState.stations as SavedWorkflowRecord['state']['stations'])
          : [],
        edges: Array.isArray(nestedState.edges)
          ? (nestedState.edges as SavedWorkflowRecord['state']['edges'])
          : [],
        canvasAnnotations: nestedState.canvasAnnotations as
          | SavedWorkflowRecord['state']['canvasAnnotations']
          | undefined,
      },
    };
  } else {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      throw new Error('Workflow "title" is required.');
    }
    const rawId =
      forcedId ??
      (typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `wf-${slugify(title)}-${crypto.randomBytes(3).toString('hex')}`);

    let networkPolicy;
    if (body.networkPolicy !== undefined && body.networkPolicy !== null) {
      networkPolicy = parseNetworkPolicy(body.networkPolicy);
    } else if (typeof body.networkPolicyJson === 'string' && body.networkPolicyJson.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body.networkPolicyJson);
      } catch {
        throw new Error('Invalid "networkPolicyJson" payload.');
      }
      networkPolicy = parseNetworkPolicy(parsed);
    }

    record = {
      id: sanitizeFirestoreId(rawId, 'wf'),
      updatedAt:
        typeof body.clientUpdatedAt === 'string' && body.clientUpdatedAt.trim()
          ? body.clientUpdatedAt.trim()
          : typeof body.updatedAt === 'string' && body.updatedAt.trim()
            ? body.updatedAt.trim()
            : new Date().toISOString(),
      state: {
        workflow: {
          title,
          slug: typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim() : slugify(title),
          description: typeof body.description === 'string' ? body.description : '',
          executionNotes: typeof body.executionNotes === 'string' ? body.executionNotes : '',
          targetHarness:
            body.targetHarness === 'github-claude' ? 'github-claude' : 'opencode',
          globalAgentIds: Array.isArray(body.globalAgentIds)
            ? (body.globalAgentIds as string[])
            : [],
          globalSkillIds: Array.isArray(body.globalSkillIds)
            ? (body.globalSkillIds as string[])
            : [],
          globalBinaryFileIds: Array.isArray(body.globalBinaryFileIds)
            ? (body.globalBinaryFileIds as string[])
            : [],
          mcpServerIds: Array.isArray(body.mcpServerIds) ? (body.mcpServerIds as string[]) : [],
          workflowTemplateId:
            typeof body.workflowTemplateId === 'string' && body.workflowTemplateId.trim()
              ? body.workflowTemplateId.trim()
              : null,
          workflowPolicyIds: Array.isArray(body.workflowPolicyIds)
            ? (body.workflowPolicyIds as string[])
            : undefined,
          inlineDefinitions: Boolean(body.inlineDefinitions),
          variables: Array.isArray(body.variables)
            ? (body.variables as SavedWorkflowRecord['state']['workflow']['variables'])
            : [],
          networkPolicy,
        },
        definitions: [],
        mcpServers: [],
        binaryFiles: [],
        stations: Array.isArray(body.stations)
          ? (body.stations as SavedWorkflowRecord['state']['stations'])
          : [],
        edges: Array.isArray(body.edges)
          ? (body.edges as SavedWorkflowRecord['state']['edges'])
          : [],
        canvasAnnotations: body.canvasAnnotations as
          | SavedWorkflowRecord['state']['canvasAnnotations']
          | undefined,
      },
    };
  }

  return serializeWorkflowForFirestore(record, ownerId);
}

export function normalizeCollectionWriteInput(
  body: Record<string, unknown>,
  ownerId: string,
  forcedId?: string,
): SerializedWorkflowCollectionData {
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!rawName) {
    throw new Error('Workspace "name" is required.');
  }
  const rawId =
    forcedId ??
    (typeof body.id === 'string' && body.id.trim()
      ? body.id.trim()
      : `col-${slugify(rawName)}-${crypto.randomBytes(3).toString('hex')}`);

  const item: WorkflowCollection = {
    id: sanitizeFirestoreId(rawId, 'col'),
    name: rawName,
    slug: typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim() : slugify(rawName),
    description: typeof body.description === 'string' ? body.description : '',
    workflowIds: Array.isArray(body.workflowIds) ? (body.workflowIds as string[]) : [],
    extraMcpServerIds: Array.isArray(body.extraMcpServerIds)
      ? (body.extraMcpServerIds as string[])
      : [],
    extraSkillIds: Array.isArray(body.extraSkillIds) ? (body.extraSkillIds as string[]) : [],
    extraAgentIds: Array.isArray(body.extraAgentIds) ? body.extraAgentIds.filter((id): id is string => typeof id === 'string') : [],
    fileIds: Array.isArray(body.fileIds) ? body.fileIds.filter((id): id is string => typeof id === 'string') : [],
    preferredHarness: (body.preferredHarness as WorkflowCollection['preferredHarness']) || 'auto',
    updatedAt:
      typeof body.updatedAt === 'string' && body.updatedAt.trim()
        ? body.updatedAt.trim()
        : typeof body.clientUpdatedAt === 'string' && body.clientUpdatedAt.trim()
          ? body.clientUpdatedAt.trim()
          : new Date().toISOString(),
  };

  return serializeWorkflowCollectionForFirestore(item, ownerId);
}

export function computeBinaryFileContentHash(meta: {
  id: string;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  tags: string[];
  updatedAt: Date | string;
}): string {
  return computeContentHash({
    id: meta.id,
    name: meta.name,
    filename: meta.filename,
    description: meta.description,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    tags: meta.tags,
    updatedAt: meta.updatedAt instanceof Date ? meta.updatedAt.toISOString() : meta.updatedAt,
  });
}
