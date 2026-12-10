import { asc, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  definitions,
  mcpServers,
  skillCatalogs,
  syncEvents,
  workflowCollections,
  workflows,
} from './schema.ts';
import { listBinaryFiles } from './binaryFiles.ts';
import { formatBinaryFileApiRecord } from '../server/binaryFileApiHelpers.ts';
import {
  buildManifestEtag,
  computeBinaryFileContentHash,
  computeContentHash,
  type ManifestHashItem,
  type SyncAction,
  type SyncResourceType,
} from '../server/catalogApiHelpers.ts';
import type {
  SerializedDefinitionData,
  SerializedMcpServerData,
  SerializedWorkflowCollectionData,
  SerializedWorkflowData,
} from '../utils/firestoreSerializer.ts';

export class CatalogForbiddenError extends Error {
  readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'CatalogForbiddenError';
  }
}

export class CatalogNotFoundError extends Error {
  readonly statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'CatalogNotFoundError';
  }
}

type DbExecutor = Pick<typeof db, 'insert' | 'select' | 'update' | 'delete'>;

export interface SyncEventRecord {
  revision: number;
  resourceType: SyncResourceType;
  resourceId: string;
  action: SyncAction;
  contentHash: string | null;
  actorId: string;
  occurredAt: string;
}

export interface SyncManifestItem {
  id: string;
  resourceType: SyncResourceType;
  ownerId: string;
  kind?: string;
  name?: string;
  updatedAt: string;
  contentHash: string;
}

export async function recordSyncEvent(
  executor: DbExecutor,
  event: {
    resourceType: SyncResourceType;
    resourceId: string;
    action: SyncAction;
    contentHash: string | null;
    actorId: string;
  },
): Promise<number> {
  const inserted = await executor
    .insert(syncEvents)
    .values({
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      action: event.action,
      contentHash: event.contentHash,
      actorId: event.actorId,
    })
    .returning({ revision: syncEvents.revision });
  return inserted[0]?.revision ?? 0;
}

export async function recordStandaloneSyncEvent(event: {
  resourceType: SyncResourceType;
  resourceId: string;
  action: SyncAction;
  contentHash: string | null;
  actorId: string;
}): Promise<number> {
  try {
    return await recordSyncEvent(db, event);
  } catch (error) {
    console.error('Failed to record sync event:', error);
    return 0;
  }
}

export async function getLatestSyncRevision(): Promise<number> {
  const rows = await db
    .select({ maxRevision: sql<number>`coalesce(max(${syncEvents.revision}), 0)` })
    .from(syncEvents);
  return Number(rows[0]?.maxRevision ?? 0);
}

export async function listSyncEventsSince(
  sinceRevision: number,
  limit: number,
): Promise<{
  latestRevision: number;
  events: SyncEventRecord[];
  hasMore: boolean;
}> {
  const [latestRevision, rows] = await Promise.all([
    getLatestSyncRevision(),
    db
      .select()
      .from(syncEvents)
      .where(gt(syncEvents.revision, sinceRevision))
      .orderBy(asc(syncEvents.revision))
      .limit(limit + 1),
  ]);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    latestRevision,
    hasMore,
    events: page.map((row) => ({
      revision: row.revision,
      resourceType: row.resourceType as SyncResourceType,
      resourceId: row.resourceId,
      action: row.action as SyncAction,
      contentHash: row.contentHash ?? null,
      actorId: row.actorId,
      occurredAt: row.occurredAt.toISOString(),
    })),
  };
}

// ---------------------------------------------------------------------------
// Row mappers (wire format matching firestoreSerializer / REST v1 schema)
// ---------------------------------------------------------------------------

export function mapDefinitionRow(row: typeof definitions.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    visibility: 'public' as const,
    kind: row.kind,
    name: row.name,
    filename: row.filename,
    description: row.description,
    content: row.content,
    tags: Array.isArray(row.tags) ? row.tags : [],
    inputs: Array.isArray(row.inputs) ? row.inputs : [],
    outputs: Array.isArray(row.outputs) ? row.outputs : [],
    ...(row.kind === 'workflow' ? { mandatory: row.mandatory === true } : {}),
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapMcpServerRow(row: typeof mcpServers.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    visibility: 'public' as const,
    key: row.key,
    name: row.name,
    description: row.description,
    opencodeJson: row.opencodeJson,
    githubJson: row.githubJson,
    tags: Array.isArray(row.tags) ? row.tags : [],
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapWorkflowRow(row: typeof workflows.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    visibility: 'public' as const,
    title: row.title,
    slug: row.slug,
    description: row.description,
    executionNotes: row.executionNotes,
    targetHarness: row.targetHarness,
    globalAgentIds: Array.isArray(row.globalAgentIds) ? row.globalAgentIds : [],
    globalSkillIds: Array.isArray(row.globalSkillIds) ? row.globalSkillIds : [],
    globalBinaryFileIds: Array.isArray(row.globalBinaryFileIds) ? row.globalBinaryFileIds : [],
    mcpServerIds: Array.isArray(row.mcpServerIds) ? row.mcpServerIds : [],
    workflowTemplateId: row.workflowTemplateId,
    workflowPolicyIds: Array.isArray(row.workflowPolicyIds) ? row.workflowPolicyIds : [],
    inlineDefinitions: row.inlineDefinitions === true,
    variables: Array.isArray(row.variables) ? row.variables : [],
    ...(typeof row.networkPolicyJson === 'string' && row.networkPolicyJson.length > 0
      ? { networkPolicyJson: row.networkPolicyJson }
      : {}),
    stations: Array.isArray(row.stations) ? row.stations : [],
    edges: Array.isArray(row.edges) ? row.edges : [],
    clientUpdatedAt: row.clientUpdatedAt,
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapCollectionRow(row: typeof workflowCollections.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    visibility: 'public' as const,
    name: row.name,
    slug: row.slug,
    description: row.description,
    workflowIds: Array.isArray(row.workflowIds) ? row.workflowIds : [],
    extraMcpServerIds: Array.isArray(row.extraMcpServerIds) ? row.extraMcpServerIds : [],
    extraSkillIds: Array.isArray(row.extraSkillIds) ? row.extraSkillIds : [],
    extraAgentIds: Array.isArray(row.extraAgentIds) ? row.extraAgentIds : [],
    fileIds: Array.isArray(row.fileIds) ? row.fileIds : [],
    preferredHarness: row.preferredHarness,
    clientUpdatedAt: row.clientUpdatedAt,
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapSkillCatalogRow(row: typeof skillCatalogs.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    url: row.url,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Definitions CRUD
// ---------------------------------------------------------------------------

export async function listDefinitions(filters?: { kind?: string; updatedAfter?: Date | null }) {
  const rows = await db.select().from(definitions).orderBy(desc(definitions.updatedAt));
  return rows
    .filter((row) => {
      if (filters?.kind && row.kind !== filters.kind) return false;
      if (filters?.updatedAfter && row.updatedAt.getTime() <= filters.updatedAfter.getTime()) {
        return false;
      }
      return true;
    })
    .map(mapDefinitionRow);
}

export async function getDefinitionById(id: string) {
  const rows = await db.select().from(definitions).where(eq(definitions.id, id)).limit(1);
  return rows[0] ? mapDefinitionRow(rows[0]) : null;
}

export async function upsertDefinition(
  data: SerializedDefinitionData,
  actorId: string,
) {
  const contentHash = computeContentHash({
    kind: data.kind,
    name: data.name,
    filename: data.filename,
    description: data.description,
    content: data.content,
    tags: data.tags,
    inputs: data.inputs,
    outputs: data.outputs,
    mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
  });

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: definitions.id, ownerId: definitions.ownerId })
      .from(definitions)
      .where(eq(definitions.id, data.id))
      .limit(1);

    if (existing.length > 0 && existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can modify this definition.');
    }

    const now = new Date();
    let savedRow: typeof definitions.$inferSelect;
    if (existing.length === 0) {
      const inserted = await tx
        .insert(definitions)
        .values({
          id: data.id,
          ownerId: actorId,
          kind: data.kind,
          name: data.name,
          filename: data.filename,
          description: data.description,
          content: data.content,
          tags: data.tags,
          inputs: data.inputs,
          outputs: data.outputs,
          mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
          contentHash,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      savedRow = inserted[0];
    } else {
      const updated = await tx
        .update(definitions)
        .set({
          kind: data.kind,
          name: data.name,
          filename: data.filename,
          description: data.description,
          content: data.content,
          tags: data.tags,
          inputs: data.inputs,
          outputs: data.outputs,
          mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
          contentHash,
          updatedAt: now,
        })
        .where(eq(definitions.id, data.id))
        .returning();
      savedRow = updated[0];
    }

    const revision = await recordSyncEvent(tx, {
      resourceType: 'definition',
      resourceId: savedRow.id,
      action: 'upsert',
      contentHash,
      actorId,
    });

    return { item: mapDefinitionRow(savedRow), revision, created: existing.length === 0 };
  });
}

export async function batchUpsertDefinitions(
  items: SerializedDefinitionData[],
  actorId: string,
  options?: { skipForeignOrNonSkill?: boolean },
) {
  return await db.transaction(async (tx) => {
    const saved: ReturnType<typeof mapDefinitionRow>[] = [];
    const skipped: string[] = [];
    let latestRevision = 0;

    for (const data of items) {
      const existing = await tx
        .select({ id: definitions.id, ownerId: definitions.ownerId, kind: definitions.kind })
        .from(definitions)
        .where(eq(definitions.id, data.id))
        .limit(1);

      if (existing.length > 0) {
        const isForeign = existing[0].ownerId !== actorId;
        const isNonSkillConflict =
          options?.skipForeignOrNonSkill === true && existing[0].kind !== 'skill';
        if (isForeign || isNonSkillConflict) {
          if (options?.skipForeignOrNonSkill) {
            skipped.push(data.name);
            continue;
          }
          throw new CatalogForbiddenError(
            `Only the original author can modify definition "${data.name}".`,
          );
        }
      }

      const contentHash = computeContentHash({
        kind: data.kind,
        name: data.name,
        filename: data.filename,
        description: data.description,
        content: data.content,
        tags: data.tags,
        inputs: data.inputs,
        outputs: data.outputs,
        mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
      });

      const now = new Date();
      let row: typeof definitions.$inferSelect;
      if (existing.length === 0) {
        const inserted = await tx
          .insert(definitions)
          .values({
            id: data.id,
            ownerId: actorId,
            kind: data.kind,
            name: data.name,
            filename: data.filename,
            description: data.description,
            content: data.content,
            tags: data.tags,
            inputs: data.inputs,
            outputs: data.outputs,
            mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
            contentHash,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        row = inserted[0];
      } else {
        const updated = await tx
          .update(definitions)
          .set({
            kind: data.kind,
            name: data.name,
            filename: data.filename,
            description: data.description,
            content: data.content,
            tags: data.tags,
            inputs: data.inputs,
            outputs: data.outputs,
            mandatory: data.kind === 'workflow' ? Boolean(data.mandatory) : false,
            contentHash,
            updatedAt: now,
          })
          .where(eq(definitions.id, data.id))
          .returning();
        row = updated[0];
      }

      latestRevision = await recordSyncEvent(tx, {
        resourceType: 'definition',
        resourceId: row.id,
        action: 'upsert',
        contentHash,
        actorId,
      });
      saved.push(mapDefinitionRow(row));
    }

    return { saved, skipped, revision: latestRevision };
  });
}

export async function deleteDefinitionById(id: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: definitions.id, ownerId: definitions.ownerId })
      .from(definitions)
      .where(eq(definitions.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new CatalogNotFoundError('Definition not found.');
    }
    if (existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can delete this definition.');
    }

    await tx.delete(definitions).where(eq(definitions.id, id));
    const revision = await recordSyncEvent(tx, {
      resourceType: 'definition',
      resourceId: id,
      action: 'delete',
      contentHash: null,
      actorId,
    });
    return { deleted: true, id, revision };
  });
}

// ---------------------------------------------------------------------------
// MCP Servers CRUD
// ---------------------------------------------------------------------------

export async function listMcpServers(updatedAfter?: Date | null) {
  const rows = await db.select().from(mcpServers).orderBy(desc(mcpServers.updatedAt));
  return rows
    .filter((row) => !updatedAfter || row.updatedAt.getTime() > updatedAfter.getTime())
    .map(mapMcpServerRow);
}

export async function getMcpServerById(id: string) {
  const rows = await db.select().from(mcpServers).where(eq(mcpServers.id, id)).limit(1);
  return rows[0] ? mapMcpServerRow(rows[0]) : null;
}

export async function upsertMcpServer(data: SerializedMcpServerData, actorId: string) {
  const contentHash = computeContentHash({
    key: data.key,
    name: data.name,
    description: data.description,
    opencodeJson: data.opencodeJson,
    githubJson: data.githubJson,
    tags: data.tags,
  });

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: mcpServers.id, ownerId: mcpServers.ownerId })
      .from(mcpServers)
      .where(eq(mcpServers.id, data.id))
      .limit(1);

    if (existing.length > 0 && existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can modify this MCP server.');
    }

    const now = new Date();
    let row: typeof mcpServers.$inferSelect;
    if (existing.length === 0) {
      const inserted = await tx
        .insert(mcpServers)
        .values({
          id: data.id,
          ownerId: actorId,
          key: data.key,
          name: data.name,
          description: data.description,
          opencodeJson: data.opencodeJson,
          githubJson: data.githubJson,
          tags: data.tags,
          contentHash,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      row = inserted[0];
    } else {
      const updated = await tx
        .update(mcpServers)
        .set({
          key: data.key,
          name: data.name,
          description: data.description,
          opencodeJson: data.opencodeJson,
          githubJson: data.githubJson,
          tags: data.tags,
          contentHash,
          updatedAt: now,
        })
        .where(eq(mcpServers.id, data.id))
        .returning();
      row = updated[0];
    }

    const revision = await recordSyncEvent(tx, {
      resourceType: 'mcp_server',
      resourceId: row.id,
      action: 'upsert',
      contentHash,
      actorId,
    });
    return { item: mapMcpServerRow(row), revision, created: existing.length === 0 };
  });
}

export async function deleteMcpServerById(id: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: mcpServers.id, ownerId: mcpServers.ownerId })
      .from(mcpServers)
      .where(eq(mcpServers.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new CatalogNotFoundError('MCP server not found.');
    }
    if (existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can delete this MCP server.');
    }

    await tx.delete(mcpServers).where(eq(mcpServers.id, id));
    const revision = await recordSyncEvent(tx, {
      resourceType: 'mcp_server',
      resourceId: id,
      action: 'delete',
      contentHash: null,
      actorId,
    });
    return { deleted: true, id, revision };
  });
}

// ---------------------------------------------------------------------------
// Workflows CRUD
// ---------------------------------------------------------------------------

export async function listWorkflows(updatedAfter?: Date | null) {
  const rows = await db.select().from(workflows).orderBy(desc(workflows.updatedAt));
  return rows
    .filter((row) => !updatedAfter || row.updatedAt.getTime() > updatedAfter.getTime())
    .map(mapWorkflowRow);
}

export async function getWorkflowById(id: string) {
  const rows = await db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
  return rows[0] ? mapWorkflowRow(rows[0]) : null;
}

export async function upsertWorkflow(data: SerializedWorkflowData, actorId: string) {
  const contentHash = computeContentHash({
    title: data.title,
    slug: data.slug,
    description: data.description,
    executionNotes: data.executionNotes,
    targetHarness: data.targetHarness,
    globalAgentIds: data.globalAgentIds,
    globalSkillIds: data.globalSkillIds,
    globalBinaryFileIds: data.globalBinaryFileIds,
    mcpServerIds: data.mcpServerIds,
    workflowTemplateId: data.workflowTemplateId,
    workflowPolicyIds: data.workflowPolicyIds ?? [],
    inlineDefinitions: data.inlineDefinitions,
    variables: data.variables,
    networkPolicyJson: data.networkPolicyJson ?? null,
    stations: data.stations,
    edges: data.edges,
  });

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: workflows.id, ownerId: workflows.ownerId })
      .from(workflows)
      .where(eq(workflows.id, data.id))
      .limit(1);

    if (existing.length > 0 && existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can modify this workflow.');
    }

    const now = new Date();
    let row: typeof workflows.$inferSelect;
    if (existing.length === 0) {
      const inserted = await tx
        .insert(workflows)
        .values({
          id: data.id,
          ownerId: actorId,
          title: data.title,
          slug: data.slug,
          description: data.description,
          executionNotes: data.executionNotes,
          targetHarness: data.targetHarness,
          globalAgentIds: data.globalAgentIds,
          globalSkillIds: data.globalSkillIds,
          globalBinaryFileIds: data.globalBinaryFileIds,
          mcpServerIds: data.mcpServerIds,
          workflowTemplateId: data.workflowTemplateId,
          workflowPolicyIds: data.workflowPolicyIds ?? [],
          inlineDefinitions: data.inlineDefinitions,
          variables: data.variables,
          networkPolicyJson: data.networkPolicyJson ?? null,
          stations: data.stations,
          edges: data.edges,
          clientUpdatedAt: data.clientUpdatedAt,
          contentHash,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      row = inserted[0];
    } else {
      const updated = await tx
        .update(workflows)
        .set({
          title: data.title,
          slug: data.slug,
          description: data.description,
          executionNotes: data.executionNotes,
          targetHarness: data.targetHarness,
          globalAgentIds: data.globalAgentIds,
          globalSkillIds: data.globalSkillIds,
          globalBinaryFileIds: data.globalBinaryFileIds,
          mcpServerIds: data.mcpServerIds,
          workflowTemplateId: data.workflowTemplateId,
          workflowPolicyIds: data.workflowPolicyIds ?? [],
          inlineDefinitions: data.inlineDefinitions,
          variables: data.variables,
          networkPolicyJson: data.networkPolicyJson ?? null,
          stations: data.stations,
          edges: data.edges,
          clientUpdatedAt: data.clientUpdatedAt,
          contentHash,
          updatedAt: now,
        })
        .where(eq(workflows.id, data.id))
        .returning();
      row = updated[0];
    }

    const revision = await recordSyncEvent(tx, {
      resourceType: 'workflow',
      resourceId: row.id,
      action: 'upsert',
      contentHash,
      actorId,
    });
    return { item: mapWorkflowRow(row), revision, created: existing.length === 0 };
  });
}

export async function deleteWorkflowById(id: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: workflows.id, ownerId: workflows.ownerId })
      .from(workflows)
      .where(eq(workflows.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new CatalogNotFoundError('Workflow not found.');
    }
    if (existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can delete this workflow.');
    }

    await tx.delete(workflows).where(eq(workflows.id, id));
    const revision = await recordSyncEvent(tx, {
      resourceType: 'workflow',
      resourceId: id,
      action: 'delete',
      contentHash: null,
      actorId,
    });
    return { deleted: true, id, revision };
  });
}

// ---------------------------------------------------------------------------
// Workflow Collections CRUD
// ---------------------------------------------------------------------------

export async function listWorkflowCollections(updatedAfter?: Date | null) {
  const rows = await db
    .select()
    .from(workflowCollections)
    .orderBy(desc(workflowCollections.updatedAt));
  return rows
    .filter((row) => !updatedAfter || row.updatedAt.getTime() > updatedAfter.getTime())
    .map(mapCollectionRow);
}

export async function getWorkflowCollectionById(id: string) {
  const rows = await db
    .select()
    .from(workflowCollections)
    .where(eq(workflowCollections.id, id))
    .limit(1);
  return rows[0] ? mapCollectionRow(rows[0]) : null;
}

export async function upsertWorkflowCollection(
  data: SerializedWorkflowCollectionData,
  actorId: string,
) {
  const contentHash = computeContentHash({
    name: data.name,
    slug: data.slug,
    description: data.description,
    workflowIds: data.workflowIds,
    extraMcpServerIds: data.extraMcpServerIds,
    extraSkillIds: data.extraSkillIds,
    extraAgentIds: data.extraAgentIds,
    fileIds: data.fileIds,
    preferredHarness: data.preferredHarness,
  });

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: workflowCollections.id, ownerId: workflowCollections.ownerId })
      .from(workflowCollections)
      .where(eq(workflowCollections.id, data.id))
      .limit(1);

    if (existing.length > 0 && existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can modify this collection.');
    }

    const now = new Date();
    let row: typeof workflowCollections.$inferSelect;
    if (existing.length === 0) {
      const inserted = await tx
        .insert(workflowCollections)
        .values({
          id: data.id,
          ownerId: actorId,
          name: data.name,
          slug: data.slug,
          description: data.description,
          workflowIds: data.workflowIds,
          extraMcpServerIds: data.extraMcpServerIds,
          extraSkillIds: data.extraSkillIds,
          extraAgentIds: data.extraAgentIds,
          fileIds: data.fileIds,
          preferredHarness: data.preferredHarness,
          clientUpdatedAt: data.clientUpdatedAt,
          contentHash,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      row = inserted[0];
    } else {
      const updated = await tx
        .update(workflowCollections)
        .set({
          name: data.name,
          slug: data.slug,
          description: data.description,
          workflowIds: data.workflowIds,
          extraMcpServerIds: data.extraMcpServerIds,
          extraSkillIds: data.extraSkillIds,
          extraAgentIds: data.extraAgentIds,
          fileIds: data.fileIds,
          preferredHarness: data.preferredHarness,
          clientUpdatedAt: data.clientUpdatedAt,
          contentHash,
          updatedAt: now,
        })
        .where(eq(workflowCollections.id, data.id))
        .returning();
      row = updated[0];
    }

    const revision = await recordSyncEvent(tx, {
      resourceType: 'workflow_collection',
      resourceId: row.id,
      action: 'upsert',
      contentHash,
      actorId,
    });
    return { item: mapCollectionRow(row), revision, created: existing.length === 0 };
  });
}

export async function deleteWorkflowCollectionById(id: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: workflowCollections.id, ownerId: workflowCollections.ownerId })
      .from(workflowCollections)
      .where(eq(workflowCollections.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new CatalogNotFoundError('Collection not found.');
    }
    if (existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can delete this collection.');
    }

    await tx.delete(workflowCollections).where(eq(workflowCollections.id, id));
    const revision = await recordSyncEvent(tx, {
      resourceType: 'workflow_collection',
      resourceId: id,
      action: 'delete',
      contentHash: null,
      actorId,
    });
    return { deleted: true, id, revision };
  });
}

// ---------------------------------------------------------------------------
// Skill Catalogs CRUD
// ---------------------------------------------------------------------------

export async function listSkillCatalogs() {
  const rows = await db.select().from(skillCatalogs).orderBy(asc(skillCatalogs.url));
  return rows.map(mapSkillCatalogRow);
}

export async function upsertSkillCatalog(id: string, url: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: skillCatalogs.id, ownerId: skillCatalogs.ownerId })
      .from(skillCatalogs)
      .where(eq(skillCatalogs.id, id))
      .limit(1);

    if (existing.length > 0 && existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can modify this skill catalog.');
    }

    const now = new Date();
    let row: typeof skillCatalogs.$inferSelect;
    if (existing.length === 0) {
      const inserted = await tx
        .insert(skillCatalogs)
        .values({
          id,
          ownerId: actorId,
          url,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      row = inserted[0];
    } else {
      const updated = await tx
        .update(skillCatalogs)
        .set({ url, updatedAt: now })
        .where(eq(skillCatalogs.id, id))
        .returning();
      row = updated[0];
    }

    const contentHash = computeContentHash({ id: row.id, url: row.url });
    const revision = await recordSyncEvent(tx, {
      resourceType: 'skill_catalog',
      resourceId: row.id,
      action: 'upsert',
      contentHash,
      actorId,
    });
    return { item: mapSkillCatalogRow(row), revision, created: existing.length === 0 };
  });
}

export async function deleteSkillCatalogById(id: string, actorId: string) {
  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: skillCatalogs.id, ownerId: skillCatalogs.ownerId })
      .from(skillCatalogs)
      .where(eq(skillCatalogs.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new CatalogNotFoundError('Skill catalog not found.');
    }
    if (existing[0].ownerId !== actorId) {
      throw new CatalogForbiddenError('Only the original author can delete this skill catalog.');
    }

    await tx.delete(skillCatalogs).where(eq(skillCatalogs.id, id));
    const revision = await recordSyncEvent(tx, {
      resourceType: 'skill_catalog',
      resourceId: id,
      action: 'delete',
      contentHash: null,
      actorId,
    });
    return { deleted: true, id, revision };
  });
}

// ---------------------------------------------------------------------------
// Full Catalog & Sync Manifest queries
// ---------------------------------------------------------------------------

export async function getFullCatalogSnapshot() {
  const [defRows, mcpRows, wfRows, colRows, catalogRows, binaryRows, revision] =
    await Promise.all([
      db.select().from(definitions).orderBy(desc(definitions.updatedAt)),
      db.select().from(mcpServers).orderBy(desc(mcpServers.updatedAt)),
      db.select().from(workflows).orderBy(desc(workflows.updatedAt)),
      db.select().from(workflowCollections).orderBy(desc(workflowCollections.updatedAt)),
      db.select().from(skillCatalogs).orderBy(asc(skillCatalogs.url)),
      listBinaryFiles(),
      getLatestSyncRevision(),
    ]);

  const mappedDefinitions = defRows.map(mapDefinitionRow);
  const mappedMcpServers = mcpRows.map(mapMcpServerRow);
  const mappedWorkflows = wfRows.map(mapWorkflowRow);
  const mappedCollections = colRows.map(mapCollectionRow);
  const mappedSkillCatalogs = catalogRows.map(mapSkillCatalogRow);
  const mappedBinaryFiles = binaryRows.map(formatBinaryFileApiRecord);

  const hashItems: ManifestHashItem[] = [
    ...defRows.map((r) => ({
      resourceType: 'definition' as const,
      id: r.id,
      contentHash: r.contentHash,
    })),
    ...mcpRows.map((r) => ({
      resourceType: 'mcp_server' as const,
      id: r.id,
      contentHash: r.contentHash,
    })),
    ...wfRows.map((r) => ({
      resourceType: 'workflow' as const,
      id: r.id,
      contentHash: r.contentHash,
    })),
    ...colRows.map((r) => ({
      resourceType: 'workflow_collection' as const,
      id: r.id,
      contentHash: r.contentHash,
    })),
    ...catalogRows.map((r) => ({
      resourceType: 'skill_catalog' as const,
      id: r.id,
      contentHash: computeContentHash({ id: r.id, url: r.url }),
    })),
    ...binaryRows.map((r) => ({
      resourceType: 'binary_file' as const,
      id: r.id,
      contentHash: computeBinaryFileContentHash(r),
    })),
  ];

  const etag = buildManifestEtag(revision, hashItems);

  return {
    revision,
    etag,
    definitions: mappedDefinitions,
    mcpServers: mappedMcpServers,
    workflows: mappedWorkflows,
    workflowCollections: mappedCollections,
    skillCatalogs: mappedSkillCatalogs,
    binaryFiles: mappedBinaryFiles,
  };
}

export async function getSyncManifest() {
  const [defRows, mcpRows, wfRows, colRows, catalogRows, binaryRows, revision] =
    await Promise.all([
      db
        .select({
          id: definitions.id,
          ownerId: definitions.ownerId,
          kind: definitions.kind,
          name: definitions.name,
          contentHash: definitions.contentHash,
          updatedAt: definitions.updatedAt,
        })
        .from(definitions),
      db
        .select({
          id: mcpServers.id,
          ownerId: mcpServers.ownerId,
          name: mcpServers.name,
          contentHash: mcpServers.contentHash,
          updatedAt: mcpServers.updatedAt,
        })
        .from(mcpServers),
      db
        .select({
          id: workflows.id,
          ownerId: workflows.ownerId,
          title: workflows.title,
          contentHash: workflows.contentHash,
          updatedAt: workflows.updatedAt,
        })
        .from(workflows),
      db
        .select({
          id: workflowCollections.id,
          ownerId: workflowCollections.ownerId,
          name: workflowCollections.name,
          contentHash: workflowCollections.contentHash,
          updatedAt: workflowCollections.updatedAt,
        })
        .from(workflowCollections),
      db
        .select({
          id: skillCatalogs.id,
          ownerId: skillCatalogs.ownerId,
          url: skillCatalogs.url,
          updatedAt: skillCatalogs.updatedAt,
        })
        .from(skillCatalogs),
      listBinaryFiles(),
      getLatestSyncRevision(),
    ]);

  const items: SyncManifestItem[] = [
    ...defRows.map((r) => ({
      id: r.id,
      resourceType: 'definition' as const,
      ownerId: r.ownerId,
      kind: r.kind,
      name: r.name,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: r.contentHash,
    })),
    ...mcpRows.map((r) => ({
      id: r.id,
      resourceType: 'mcp_server' as const,
      ownerId: r.ownerId,
      name: r.name,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: r.contentHash,
    })),
    ...wfRows.map((r) => ({
      id: r.id,
      resourceType: 'workflow' as const,
      ownerId: r.ownerId,
      name: r.title,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: r.contentHash,
    })),
    ...colRows.map((r) => ({
      id: r.id,
      resourceType: 'workflow_collection' as const,
      ownerId: r.ownerId,
      name: r.name,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: r.contentHash,
    })),
    ...catalogRows.map((r) => ({
      id: r.id,
      resourceType: 'skill_catalog' as const,
      ownerId: r.ownerId,
      name: r.url,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: computeContentHash({ id: r.id, url: r.url }),
    })),
    ...binaryRows.map((r) => ({
      id: r.id,
      resourceType: 'binary_file' as const,
      ownerId: r.ownerId,
      name: r.name,
      updatedAt: r.updatedAt.toISOString(),
      contentHash: computeBinaryFileContentHash(r),
    })),
  ];

  const etag = buildManifestEtag(
    revision,
    items.map((item) => ({
      resourceType: item.resourceType,
      id: item.id,
      contentHash: item.contentHash,
    })),
  );

  return {
    revision,
    etag,
    generatedAt: new Date().toISOString(),
    counts: {
      definitions: defRows.length,
      mcpServers: mcpRows.length,
      workflows: wfRows.length,
      workflowCollections: colRows.length,
      skillCatalogs: catalogRows.length,
      binaryFiles: binaryRows.length,
    },
    items,
  };
}
