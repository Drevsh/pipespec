import { desc, eq } from 'drizzle-orm';
import { db } from '../index.ts';
import { mcpServers } from '../schema.ts';
import { computeContentHash } from '../../server/catalogApiHelpers.ts';
import type { SerializedMcpServerData } from '../../utils/catalogSerializer.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from './shared.ts';
import { recordSyncEvent } from './syncEvents.ts';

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
