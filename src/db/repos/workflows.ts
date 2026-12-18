import { desc, eq } from 'drizzle-orm';
import { db } from '../index.ts';
import { workflows } from '../schema.ts';
import { computeContentHash } from '../../server/catalogApiHelpers.ts';
import type { SerializedWorkflowData } from '../../utils/catalogSerializer.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from './shared.ts';
import { recordSyncEvent } from './syncEvents.ts';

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
    canvasAnnotations: row.canvasAnnotations || { phaseFrames: [], stickyNotes: [] },
    clientUpdatedAt: row.clientUpdatedAt,
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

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
    canvasAnnotations: data.canvasAnnotations,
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
          canvasAnnotations: data.canvasAnnotations,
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
          canvasAnnotations: data.canvasAnnotations,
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
