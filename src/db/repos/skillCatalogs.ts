import { asc, eq } from 'drizzle-orm';
import { db } from '../index.ts';
import { skillCatalogs } from '../schema.ts';
import { computeContentHash } from '../../server/catalogApiHelpers.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from './shared.ts';
import { recordSyncEvent } from './syncEvents.ts';

export function mapSkillCatalogRow(row: typeof skillCatalogs.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    url: row.url,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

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
