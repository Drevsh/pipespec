import { desc, eq } from 'drizzle-orm';
import { db } from '../index.ts';
import { workflowCollections } from '../schema.ts';
import { computeContentHash } from '../../server/catalogApiHelpers.ts';
import type { SerializedWorkflowCollectionData } from '../../utils/catalogSerializer.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from './shared.ts';
import { recordSyncEvent } from './syncEvents.ts';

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
