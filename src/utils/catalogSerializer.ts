import type {
  BinaryFileAsset,
  CanvasAnnotations,
  CanvasStation,
  CollectionHarnessPreference,
  DefinitionKind,
  EdgeConditionType,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  SkillAttachedFile,
  WorkflowCollection,
  WorkflowHarness,
  WorkflowVariable,
} from '../types/pipeline.ts';
import { getWorkflowPolicyIds } from './workflowPolicies.ts';
import { getStationWidth } from '../features/canvas/canvasGeometry.ts';
import {
  buildBinaryStoragePath,
  isSafeDownloadUrl,
  MAX_BINARY_FILE_BYTES,
  sanitizeBinaryFilename,
} from './binaryFiles.ts';
import { sanitizeSkillAttachedFiles } from './skillAttachments.ts';
import { slugify } from './markdownParser.ts';
import { normalizeMcpServer } from './mcpConfig.ts';
import { normalizeDefinitionsList } from './workspaceMigrations.ts';
import {
  MAX_CANVAS_STICKY_NOTE_LENGTH,
  normalizeCanvasAnnotations,
} from './canvasAnnotations.ts';
import { NetworkPolicyError, parseNetworkPolicy } from './networkPolicy.ts';
import type { SavedWorkflowRecord } from './workspaceStore.ts';

// Shared volumetric limits & patterns enforced across PostgreSQL REST API and backup payloads
export const CATALOG_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  mcpKeyPattern: /^[a-zA-Z0-9_.-]+$/,
  maxIdLength: 128,
  maxNameLength: 200,
  maxFilenameLength: 200,
  maxDescriptionLength: 2000,
  maxExecutionNotesLength: 20000,
  maxContentLength: 100000,
  maxMcpJsonLength: 50000,
  maxTags: 30,
  maxTagLength: 200,
  maxInputsOutputs: 50,
  maxAssignedIds: 100,
  maxVariables: 100,
  maxStations: 200,
  maxEdges: 400,
  maxCanvasPhaseFrames: 100,
  maxCanvasStickyNotes: 100,
  maxCanvasStickyNoteLength: MAX_CANVAS_STICKY_NOTE_LENGTH,
  maxClientUpdatedAtLength: 64,
} as const;

export const FIRESTORE_LIMITS = CATALOG_LIMITS;

const VALID_KINDS: DefinitionKind[] = ['station', 'agent', 'skill', 'workflow'];
const VALID_HARNESSES: WorkflowHarness[] = ['opencode', 'github-claude'];
const VALID_EDGE_CONDITIONS: EdgeConditionType[] = ['default', 'on-pass', 'on-fail', 'retry'];
const VALID_COLLECTION_HARNESSES: CollectionHarnessPreference[] = [
  'auto',
  'opencode',
  'github-copilot',
  'claude-code',
  'generic',
];

function clampString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value : '';
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

export function sanitizeCatalogId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATALOG_LIMITS.maxIdLength);

  if (cleaned.length > 0 && CATALOG_LIMITS.idPattern.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export const sanitizeFirestoreId = sanitizeCatalogId;

export function sanitizeMcpKey(raw: string, fallback = 'mcp-server'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATALOG_LIMITS.maxIdLength);

  if (cleaned.length > 0 && CATALOG_LIMITS.mcpKeyPattern.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

function sanitizeStringList(
  items: unknown,
  maxItems: number,
  maxItemLength = CATALOG_LIMITS.maxTagLength,
): string[] {
  if (!Array.isArray(items)) return [];
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    result.push(trimmed.slice(0, maxItemLength));
    if (result.length >= maxItems) break;
  }
  return result;
}

function sanitizeIdList(items: unknown, maxItems: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, CATALOG_LIMITS.maxIdLength);
    if (!clean || !CATALOG_LIMITS.idPattern.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= maxItems) break;
  }
  return result;
}

export interface SerializedDefinitionData {
  id: string;
  ownerId: string;
  visibility: 'public';
  kind: DefinitionKind;
  name: string;
  filename: string;
  description: string;
  content: string;
  tags: string[];
  inputs: string[];
  outputs: string[];
  mandatory?: boolean;
  attachedFiles?: SkillAttachedFile[];
}

export interface SerializedMcpServerData {
  id: string;
  ownerId: string;
  visibility: 'public';
  key: string;
  name: string;
  description: string;
  opencodeJson: string;
  githubJson: string;
  tags: string[];
}

export interface SerializedWorkflowData {
  id: string;
  ownerId: string;
  visibility: 'public';
  title: string;
  slug: string;
  description: string;
  executionNotes: string;
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  globalBinaryFileIds: string[];
  mcpServerIds: string[];
  workflowTemplateId: string;
  workflowPolicyIds?: string[];
  inlineDefinitions: boolean;
  variables: WorkflowVariable[];
  networkPolicyJson?: string;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  canvasAnnotations: CanvasAnnotations;
  clientUpdatedAt: string;
}

export interface SerializedBinaryFileData {
  id: string;
  ownerId: string;
  visibility: 'public';
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  tags: string[];
  clientUpdatedAt: string;
}

export interface SerializedWorkflowCollectionData {
  id: string;
  ownerId: string;
  visibility: 'public';
  name: string;
  slug: string;
  description: string;
  workflowIds: string[];
  extraMcpServerIds: string[];
  extraSkillIds: string[];
  extraAgentIds: string[];
  fileIds: string[];
  preferredHarness: CollectionHarnessPreference;
  clientUpdatedAt: string;
}

export function serializeDefinitionForFirestore(
  def: MarkdownDefinition,
  ownerId: string,
): SerializedDefinitionData {
  const safeId = sanitizeCatalogId(def.id, def.kind || 'def');
  const safeKind: DefinitionKind = VALID_KINDS.includes(def.kind) ? def.kind : 'skill';
  const safeName = clampString(
    def.name.trim() || 'Untitled Definition',
    CATALOG_LIMITS.maxNameLength,
  );
  const safeFilename = clampString(
    def.filename.trim() || `${slugify(safeName)}.md`,
    CATALOG_LIMITS.maxFilenameLength,
  );

  const attachedFiles =
    safeKind === 'skill' ? sanitizeSkillAttachedFiles(def.attachedFiles) : [];

  return {
    id: safeId,
    ownerId,
    visibility: 'public',
    kind: safeKind,
    name: safeName,
    filename: safeFilename,
    description: clampString(def.description || '', CATALOG_LIMITS.maxDescriptionLength),
    content: clampString(def.content || '', CATALOG_LIMITS.maxContentLength),
    tags: sanitizeStringList(def.tags, CATALOG_LIMITS.maxTags),
    inputs: sanitizeStringList(def.inputs, CATALOG_LIMITS.maxInputsOutputs),
    outputs: sanitizeStringList(def.outputs, CATALOG_LIMITS.maxInputsOutputs),
    ...(safeKind === 'workflow' ? { mandatory: Boolean(def.mandatory) } : {}),
    ...(safeKind === 'skill' && attachedFiles.length > 0 ? { attachedFiles } : {}),
  };
}

export function deserializeDefinitionFromFirestore(
  raw: Record<string, unknown>,
): MarkdownDefinition | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const kind: DefinitionKind = VALID_KINDS.includes(raw.kind as DefinitionKind)
    ? (raw.kind as DefinitionKind)
    : 'skill';
  const inputs = sanitizeStringList(raw.inputs, CATALOG_LIMITS.maxInputsOutputs);
  const outputs = sanitizeStringList(raw.outputs, CATALOG_LIMITS.maxInputsOutputs);
  const attachedFiles = kind === 'skill' ? sanitizeSkillAttachedFiles(raw.attachedFiles) : [];

  return {
    id: raw.id,
    kind,
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Untitled Definition',
    filename: typeof raw.filename === 'string' && raw.filename ? raw.filename : `${raw.id}.md`,
    description: typeof raw.description === 'string' ? raw.description : '',
    content: typeof raw.content === 'string' ? raw.content : '',
    tags: sanitizeStringList(raw.tags, CATALOG_LIMITS.maxTags),
    ...(inputs.length > 0 ? { inputs } : {}),
    ...(outputs.length > 0 ? { outputs } : {}),
    ...(kind === 'workflow' && raw.mandatory === true ? { mandatory: true } : {}),
    ...(kind === 'skill' && attachedFiles.length > 0 ? { attachedFiles } : {}),
  };
}

export function serializeMcpServerForFirestore(
  server: McpServerConfig,
  ownerId: string,
): SerializedMcpServerData {
  const normalized = normalizeMcpServer(server);
  const safeId = sanitizeCatalogId(normalized.id, 'mcp');
  const safeKey = sanitizeMcpKey(normalized.key || normalized.name, 'mcp-server');
  const safeName = clampString(
    normalized.name.trim() || safeKey,
    CATALOG_LIMITS.maxNameLength,
  );

  return {
    id: safeId,
    ownerId,
    visibility: 'public',
    key: safeKey,
    name: safeName,
    description: clampString(normalized.description || '', CATALOG_LIMITS.maxDescriptionLength),
    opencodeJson: clampString(normalized.opencodeJson || '', CATALOG_LIMITS.maxMcpJsonLength),
    githubJson: clampString(normalized.githubJson || '', CATALOG_LIMITS.maxMcpJsonLength),
    tags: sanitizeStringList(normalized.tags, CATALOG_LIMITS.maxTags),
  };
}

export function deserializeMcpServerFromFirestore(
  raw: Record<string, unknown>,
): McpServerConfig | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const opencodeJson = typeof raw.opencodeJson === 'string' ? raw.opencodeJson : '';
  const githubJson = typeof raw.githubJson === 'string' ? raw.githubJson : '';
  const tags = sanitizeStringList(raw.tags, CATALOG_LIMITS.maxTags);

  return normalizeMcpServer({
    id: raw.id,
    key: typeof raw.key === 'string' && raw.key ? raw.key : raw.id,
    name: typeof raw.name === 'string' && raw.name ? raw.name : String(raw.key || raw.id),
    description: typeof raw.description === 'string' ? raw.description : '',
    ...(opencodeJson ? { opencodeJson } : {}),
    ...(githubJson ? { githubJson } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  });
}

function sanitizeVariables(vars: WorkflowVariable[] | undefined): WorkflowVariable[] {
  if (!Array.isArray(vars)) return [];
  const out: WorkflowVariable[] = [];
  for (const v of vars) {
    if (!v || typeof v !== 'object') continue;
    const item: WorkflowVariable = {
      id: sanitizeCatalogId(String(v.id || ''), 'var'),
      key: clampString(String(v.key || 'var'), 128),
      defaultValue: clampString(String(v.defaultValue ?? ''), 1000),
    };
    if (typeof v.description === 'string' && v.description.trim()) {
      item.description = clampString(v.description.trim(), 500);
    }
    out.push(item);
    if (out.length >= CATALOG_LIMITS.maxVariables) break;
  }
  return out;
}

function sanitizeStations(stations: CanvasStation[] | undefined): CanvasStation[] {
  if (!Array.isArray(stations)) return [];
  const out: CanvasStation[] = [];
  for (const st of stations) {
    if (!st || typeof st !== 'object') continue;
    const binaryFileIds = sanitizeIdList(st.binaryFileIds, CATALOG_LIMITS.maxAssignedIds);
    const node: CanvasStation = {
      id: sanitizeCatalogId(String(st.id || ''), 'st'),
      definitionId: sanitizeCatalogId(String(st.definitionId || ''), 'def'),
      label: clampString(String(st.label || 'Station'), CATALOG_LIMITS.maxNameLength),
      x: typeof st.x === 'number' && Number.isFinite(st.x) ? Math.round(st.x) : 0,
      y: typeof st.y === 'number' && Number.isFinite(st.y) ? Math.round(st.y) : 0,
      agentIds: sanitizeIdList(st.agentIds, CATALOG_LIMITS.maxAssignedIds),
      skillIds: sanitizeIdList(st.skillIds, CATALOG_LIMITS.maxAssignedIds),
    };
    if (binaryFileIds.length > 0) {
      node.binaryFileIds = binaryFileIds;
    }
    if (typeof st.notes === 'string' && st.notes.trim()) {
      node.notes = clampString(st.notes, 4000);
    }
    if (typeof st.width === 'number' && Number.isFinite(st.width)) {
      node.width = getStationWidth(st);
    }
    if (typeof st.optional === 'boolean') {
      node.optional = st.optional;
    }
    out.push(node);
    if (out.length >= CATALOG_LIMITS.maxStations) break;
  }
  return out;
}

function sanitizeEdges(edges: PipelineEdge[] | undefined): PipelineEdge[] {
  if (!Array.isArray(edges)) return [];
  const out: PipelineEdge[] = [];
  for (const edge of edges) {
    if (!edge || typeof edge !== 'object') continue;
    const clean: PipelineEdge = {
      id: sanitizeCatalogId(String(edge.id || ''), 'edge'),
      sourceId: sanitizeCatalogId(String(edge.sourceId || ''), 'st'),
      targetId: sanitizeCatalogId(String(edge.targetId || ''), 'st'),
    };
    if (typeof edge.label === 'string' && edge.label.trim()) {
      clean.label = clampString(edge.label, 200);
    }
    if (edge.conditionType && VALID_EDGE_CONDITIONS.includes(edge.conditionType)) {
      clean.conditionType = edge.conditionType;
    }
    if (typeof edge.requiresApproval === 'boolean') {
      clean.requiresApproval = edge.requiresApproval;
    }
    if (typeof edge.approvalPrompt === 'string' && edge.approvalPrompt.trim()) {
      clean.approvalPrompt = clampString(edge.approvalPrompt, 1000);
    }
    if (typeof edge.maxRetries === 'number' && Number.isFinite(edge.maxRetries)) {
      clean.maxRetries = Math.max(0, Math.min(20, Math.round(edge.maxRetries)));
    }
    out.push(clean);
    if (out.length >= CATALOG_LIMITS.maxEdges) break;
  }
  return out;
}

function sanitizeCanvasAnnotations(
  annotations: unknown,
  stations: CanvasStation[],
): CanvasAnnotations {
  const normalized = normalizeCanvasAnnotations(annotations, stations);
  const phaseFrameIds = new Set<string>();
  const phaseFrames = normalized.phaseFrames.flatMap((frame) => {
    const id = sanitizeCatalogId(frame.id, 'phase');
    if (phaseFrameIds.has(id)) return [];
    phaseFrameIds.add(id);
    return [{ ...frame, id }];
  }).slice(0, CATALOG_LIMITS.maxCanvasPhaseFrames);
  const stickyNoteIds = new Set<string>();
  const stickyNotes = normalized.stickyNotes.flatMap((note) => {
    const id = sanitizeCatalogId(note.id, 'note');
    if (stickyNoteIds.has(id)) return [];
    stickyNoteIds.add(id);
    return [{ ...note, id }];
  }).slice(0, CATALOG_LIMITS.maxCanvasStickyNotes);
  return { phaseFrames, stickyNotes };
}

export function serializeWorkflowForFirestore(
  record: SavedWorkflowRecord,
  ownerId: string,
): SerializedWorkflowData {
  const wf = record.state.workflow;
  const workflowPolicyIds = getWorkflowPolicyIds(wf, record.state.definitions);
  if (workflowPolicyIds.length > CATALOG_LIMITS.maxAssignedIds) {
    throw new Error(`Cannot publish a workflow with more than ${CATALOG_LIMITS.maxAssignedIds} policies.`);
  }
  const networkPolicy = parseNetworkPolicy(wf.networkPolicy);
  const safeId = sanitizeCatalogId(record.id, 'wf');
  const safeTitle = clampString(
    (wf.title || '').trim() || 'Untitled AI Pipeline',
    CATALOG_LIMITS.maxNameLength,
  );
  const safeSlug = sanitizeCatalogId(slugify(wf.slug || safeTitle), 'workflow');
  const safeHarness: WorkflowHarness = VALID_HARNESSES.includes(wf.targetHarness)
    ? wf.targetHarness
    : 'opencode';
  const rawTemplateId = (workflowPolicyIds[0] || '').trim();
  const safeTemplateId =
    rawTemplateId && CATALOG_LIMITS.idPattern.test(rawTemplateId)
      ? rawTemplateId.slice(0, CATALOG_LIMITS.maxIdLength)
      : '';

  const stations = sanitizeStations(record.state.stations);
  return {
    id: safeId,
    ownerId,
    visibility: 'public',
    title: safeTitle,
    slug: safeSlug,
    description: clampString(wf.description || '', CATALOG_LIMITS.maxDescriptionLength),
    executionNotes: clampString(
      wf.executionNotes || '',
      CATALOG_LIMITS.maxExecutionNotesLength,
    ),
    targetHarness: safeHarness,
    globalAgentIds: sanitizeIdList(wf.globalAgentIds, CATALOG_LIMITS.maxAssignedIds),
    globalSkillIds: sanitizeIdList(wf.globalSkillIds, CATALOG_LIMITS.maxAssignedIds),
    globalBinaryFileIds: sanitizeIdList(wf.globalBinaryFileIds, CATALOG_LIMITS.maxAssignedIds),
    mcpServerIds: sanitizeIdList(wf.mcpServerIds, CATALOG_LIMITS.maxAssignedIds),
    workflowTemplateId: safeTemplateId,
    workflowPolicyIds: sanitizeIdList(workflowPolicyIds, CATALOG_LIMITS.maxAssignedIds),
    inlineDefinitions: Boolean(wf.inlineDefinitions),
    variables: sanitizeVariables(wf.variables),
    ...(networkPolicy ? { networkPolicyJson: JSON.stringify(networkPolicy) } : {}),
    stations,
    edges: sanitizeEdges(record.state.edges),
    canvasAnnotations: sanitizeCanvasAnnotations(record.state.canvasAnnotations, stations),
    clientUpdatedAt: clampString(
      record.updatedAt || new Date().toISOString(),
      CATALOG_LIMITS.maxClientUpdatedAtLength,
    ),
  };
}

export function deserializeWorkflowFromFirestore(
  raw: Record<string, unknown>,
  definitions: MarkdownDefinition[],
  mcpServers: McpServerConfig[],
  binaryFiles: BinaryFileAsset[] = [],
): SavedWorkflowRecord | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const targetHarness: WorkflowHarness = VALID_HARNESSES.includes(
    raw.targetHarness as WorkflowHarness,
  )
    ? (raw.targetHarness as WorkflowHarness)
    : 'opencode';
  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Untitled AI Pipeline';
  const slug =
    typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug : slugify(title);
  const workflowTemplateId =
    typeof raw.workflowTemplateId === 'string' && raw.workflowTemplateId.trim()
      ? raw.workflowTemplateId.trim()
      : null;
  let networkPolicy;
  if ('networkPolicyJson' in raw) {
    if (typeof raw.networkPolicyJson !== 'string') {
      throw new NetworkPolicyError('Invalid published workflow network policy.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.networkPolicyJson);
    } catch {
      throw new NetworkPolicyError('Invalid published workflow network policy JSON.');
    }
    networkPolicy = parseNetworkPolicy(parsed);
    if (!networkPolicy) throw new NetworkPolicyError('Invalid published workflow network policy.');
  }

  const stations = sanitizeStations(raw.stations as CanvasStation[] | undefined);
  return {
    id: raw.id,
    updatedAt:
      typeof raw.clientUpdatedAt === 'string' && raw.clientUpdatedAt
        ? raw.clientUpdatedAt
        : new Date().toISOString(),
    state: {
      workflow: {
        title,
        slug,
        description: typeof raw.description === 'string' ? raw.description : '',
        executionNotes: typeof raw.executionNotes === 'string' ? raw.executionNotes : '',
        targetHarness,
        globalAgentIds: sanitizeIdList(raw.globalAgentIds, CATALOG_LIMITS.maxAssignedIds),
        globalSkillIds: sanitizeIdList(raw.globalSkillIds, CATALOG_LIMITS.maxAssignedIds),
        globalBinaryFileIds: sanitizeIdList(
          raw.globalBinaryFileIds,
          CATALOG_LIMITS.maxAssignedIds,
        ),
        mcpServerIds: sanitizeIdList(raw.mcpServerIds, CATALOG_LIMITS.maxAssignedIds),
        workflowTemplateId,
        workflowPolicyIds: Array.isArray(raw.workflowPolicyIds)
          ? sanitizeIdList(raw.workflowPolicyIds, CATALOG_LIMITS.maxAssignedIds)
          : undefined,
        inlineDefinitions: Boolean(raw.inlineDefinitions),
        variables: sanitizeVariables(raw.variables as WorkflowVariable[] | undefined),
        networkPolicy,
      },
      definitions,
      mcpServers,
      binaryFiles,
      stations,
      edges: sanitizeEdges(raw.edges as PipelineEdge[] | undefined),
      canvasAnnotations: sanitizeCanvasAnnotations(raw.canvasAnnotations, stations),
    },
  };
}

export function generateBinaryFileId(): string {
  return `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function serializeBinaryFileForFirestore(
  asset: BinaryFileAsset,
  ownerId: string,
): SerializedBinaryFileData {
  const safeId = sanitizeCatalogId(asset.id, 'file');
  const safeFilename = clampString(
    sanitizeBinaryFilename(asset.filename || asset.name || 'attachment.bin'),
    CATALOG_LIMITS.maxFilenameLength,
  );
  const safeName = clampString(
    (asset.name || '').trim() || safeFilename,
    CATALOG_LIMITS.maxNameLength,
  );
  const safeMime = clampString(
    (asset.mimeType || '').trim() || 'application/octet-stream',
    128,
  );
  const rawSize =
    typeof asset.sizeBytes === 'number' && Number.isFinite(asset.sizeBytes)
      ? Math.round(asset.sizeBytes)
      : 0;
  const safeSize = Math.max(0, Math.min(MAX_BINARY_FILE_BYTES, rawSize));
  const expectedPrefix = `public_files/${ownerId}/${safeId}/`;
  const rawStoragePath = (asset.storagePath || '').trim();
  const safeStoragePath =
    rawStoragePath.startsWith(expectedPrefix) &&
    !rawStoragePath.slice(expectedPrefix.length).includes('/') &&
    rawStoragePath.slice(expectedPrefix.length).length > 0
      ? clampString(rawStoragePath, 512)
      : clampString(buildBinaryStoragePath(ownerId, safeId, safeFilename), 512);
  const rawDownloadUrl = (asset.downloadUrl || '').trim();
  const safeDownloadUrl = isSafeDownloadUrl(rawDownloadUrl)
    ? clampString(rawDownloadUrl, 2048)
    : '';

  return {
    id: safeId,
    ownerId,
    visibility: 'public',
    name: safeName,
    filename: safeFilename,
    description: clampString(asset.description || '', CATALOG_LIMITS.maxDescriptionLength),
    mimeType: safeMime,
    sizeBytes: safeSize,
    storagePath: safeStoragePath,
    downloadUrl: safeDownloadUrl,
    tags: sanitizeStringList(asset.tags, CATALOG_LIMITS.maxTags),
    clientUpdatedAt: clampString(
      asset.updatedAt || new Date().toISOString(),
      CATALOG_LIMITS.maxClientUpdatedAtLength,
    ),
  };
}

export function deserializeBinaryFileFromFirestore(
  raw: Record<string, unknown>,
): BinaryFileAsset | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const filename = sanitizeBinaryFilename(
    typeof raw.filename === 'string' && raw.filename ? raw.filename : raw.id,
  );
  const name =
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : filename;
  const rawDownloadUrl = typeof raw.downloadUrl === 'string' ? raw.downloadUrl.trim() : '';
  const downloadUrl = isSafeDownloadUrl(rawDownloadUrl) ? rawDownloadUrl : '';
  const rawSize =
    typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes)
      ? Math.max(0, Math.min(MAX_BINARY_FILE_BYTES, Math.round(raw.sizeBytes)))
      : 0;

  return {
    id: raw.id,
    name,
    filename,
    description: typeof raw.description === 'string' ? raw.description : '',
    mimeType:
      typeof raw.mimeType === 'string' && raw.mimeType.trim()
        ? raw.mimeType.trim()
        : 'application/octet-stream',
    sizeBytes: rawSize,
    storagePath: typeof raw.storagePath === 'string' ? raw.storagePath : '',
    downloadUrl,
    tags: sanitizeStringList(raw.tags, CATALOG_LIMITS.maxTags),
    updatedAt:
      typeof raw.clientUpdatedAt === 'string' && raw.clientUpdatedAt
        ? raw.clientUpdatedAt
        : new Date().toISOString(),
  };
}

export function generateWorkflowCollectionId(): string {
  return `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function serializeWorkflowCollectionForFirestore(
  collectionItem: WorkflowCollection,
  ownerId: string,
): SerializedWorkflowCollectionData {
  const safeId = sanitizeCatalogId(collectionItem.id, 'col');
  const safeName = clampString(
    (collectionItem.name || '').trim() || 'Untitled Workspace',
    CATALOG_LIMITS.maxNameLength,
  );
  const safeSlug = sanitizeCatalogId(
    slugify(collectionItem.slug || safeName),
    'collection',
  );
  const safePreferredHarness: CollectionHarnessPreference =
    VALID_COLLECTION_HARNESSES.includes(collectionItem.preferredHarness)
      ? collectionItem.preferredHarness
      : 'auto';

  return {
    id: safeId,
    ownerId,
    visibility: 'public',
    name: safeName,
    slug: safeSlug,
    description: clampString(
      collectionItem.description || '',
      CATALOG_LIMITS.maxDescriptionLength,
    ),
    workflowIds: sanitizeIdList(collectionItem.workflowIds, CATALOG_LIMITS.maxAssignedIds),
    extraMcpServerIds: sanitizeIdList(
      collectionItem.extraMcpServerIds,
      CATALOG_LIMITS.maxAssignedIds,
    ),
    extraSkillIds: sanitizeIdList(
      collectionItem.extraSkillIds,
      CATALOG_LIMITS.maxAssignedIds,
    ),
    extraAgentIds: sanitizeIdList(collectionItem.extraAgentIds, CATALOG_LIMITS.maxAssignedIds),
    fileIds: sanitizeIdList(collectionItem.fileIds, CATALOG_LIMITS.maxAssignedIds),
    preferredHarness: safePreferredHarness,
    clientUpdatedAt: clampString(
      collectionItem.updatedAt || new Date().toISOString(),
      CATALOG_LIMITS.maxClientUpdatedAtLength,
    ),
  };
}

export function deserializeWorkflowCollectionFromFirestore(
  raw: Record<string, unknown>,
): WorkflowCollection | null {
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const name =
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Workspace';
  const slug =
    typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug.trim() : slugify(name);
  const preferredHarness: CollectionHarnessPreference = VALID_COLLECTION_HARNESSES.includes(
    raw.preferredHarness as CollectionHarnessPreference,
  )
    ? (raw.preferredHarness as CollectionHarnessPreference)
    : 'auto';

  return {
    id: raw.id,
    name,
    slug,
    description: typeof raw.description === 'string' ? raw.description : '',
    workflowIds: sanitizeIdList(raw.workflowIds, CATALOG_LIMITS.maxAssignedIds),
    extraMcpServerIds: sanitizeIdList(
      raw.extraMcpServerIds,
      CATALOG_LIMITS.maxAssignedIds,
    ),
    extraSkillIds: sanitizeIdList(raw.extraSkillIds, CATALOG_LIMITS.maxAssignedIds),
    extraAgentIds: sanitizeIdList(raw.extraAgentIds, CATALOG_LIMITS.maxAssignedIds),
    fileIds: sanitizeIdList(raw.fileIds, CATALOG_LIMITS.maxAssignedIds),
    preferredHarness,
    updatedAt:
      typeof raw.clientUpdatedAt === 'string' && raw.clientUpdatedAt
        ? raw.clientUpdatedAt
        : new Date().toISOString(),
  };
}

/**
 * Merges publicly loaded catalog items from PostgreSQL on top of built-in starter items.
 * Remote catalog rows take precedence on matching IDs so community edits
 * and newly uploaded definitions/MCP servers appear immediately to all visitors.
 */
export function mergeCatalogWithStarters(params: {
  starterDefinitions: MarkdownDefinition[];
  starterMcpServers: McpServerConfig[];
  remoteDefinitionDocs: Record<string, unknown>[];
  remoteMcpServerDocs: Record<string, unknown>[];
  remoteWorkflowDocs: Record<string, unknown>[];
  remoteBinaryFileDocs?: Record<string, unknown>[];
  remoteCollectionDocs?: Record<string, unknown>[];
}): {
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
} {
  const ownerByDefId: Record<string, string> = {};
  const remoteDefMap = new Map<string, MarkdownDefinition>();
  for (const raw of params.remoteDefinitionDocs) {
    const def = deserializeDefinitionFromFirestore(raw);
    if (!def) continue;
    remoteDefMap.set(def.id, def);
    if (typeof raw.ownerId === 'string' && raw.ownerId) {
      ownerByDefId[def.id] = raw.ownerId;
    }
  }

  const mergedDefs: MarkdownDefinition[] = [
    ...remoteDefMap.values(),
    ...params.starterDefinitions.filter((d) => !remoteDefMap.has(d.id)),
  ];
  const definitions = normalizeDefinitionsList(mergedDefs);

  const ownerByMcpId: Record<string, string> = {};
  const remoteMcpMap = new Map<string, McpServerConfig>();
  for (const raw of params.remoteMcpServerDocs) {
    const srv = deserializeMcpServerFromFirestore(raw);
    if (!srv) continue;
    remoteMcpMap.set(srv.id, srv);
    if (typeof raw.ownerId === 'string' && raw.ownerId) {
      ownerByMcpId[srv.id] = raw.ownerId;
    }
  }
  const mcpServers: McpServerConfig[] = [
    ...remoteMcpMap.values(),
    ...params.starterMcpServers
      .map(normalizeMcpServer)
      .filter((s) => !remoteMcpMap.has(s.id)),
  ];

  const ownerByBinaryFileId: Record<string, string> = {};
  const binaryFiles: BinaryFileAsset[] = [];
  for (const raw of params.remoteBinaryFileDocs || []) {
    const asset = deserializeBinaryFileFromFirestore(raw);
    if (!asset) continue;
    binaryFiles.push(asset);
    if (typeof raw.ownerId === 'string' && raw.ownerId) {
      ownerByBinaryFileId[asset.id] = raw.ownerId;
    }
  }
  binaryFiles.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const ownerByWorkflowId: Record<string, string> = {};
  const workflows: SavedWorkflowRecord[] = [];
  for (const raw of params.remoteWorkflowDocs) {
    let wf;
    try {
      wf = deserializeWorkflowFromFirestore(raw, definitions, mcpServers, binaryFiles);
    } catch (error) {
      if (!(error instanceof NetworkPolicyError)) throw error;
      console.error(`Skipping published workflow ${String(raw.id)}: ${error.message}`);
      continue;
    }
    if (!wf) continue;
    workflows.push(wf);
    if (typeof raw.ownerId === 'string' && raw.ownerId) {
      ownerByWorkflowId[wf.id] = raw.ownerId;
    }
  }
  workflows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const ownerByCollectionId: Record<string, string> = {};
  const workflowCollections: WorkflowCollection[] = [];
  for (const raw of params.remoteCollectionDocs || []) {
    const col = deserializeWorkflowCollectionFromFirestore(raw);
    if (!col) continue;
    workflowCollections.push(col);
    if (typeof raw.ownerId === 'string' && raw.ownerId) {
      ownerByCollectionId[col.id] = raw.ownerId;
    }
  }
  workflowCollections.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return {
    definitions,
    mcpServers,
    binaryFiles,
    workflows,
    workflowCollections,
    ownerByDefId,
    ownerByMcpId,
    ownerByBinaryFileId,
    ownerByWorkflowId,
    ownerByCollectionId,
  };
}
