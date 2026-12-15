import { desc, eq } from 'drizzle-orm';
import { db } from '../index.ts';
import { binaryFiles, definitions } from '../schema.ts';
import { computeBinaryFileContentHash, computeContentHash, type ImportedCatalogFile } from '../../server/catalogApiHelpers.ts';
import { formatBinaryFileApiRecord } from '../../server/binaryFileApiHelpers.ts';
import type { SerializedDefinitionData } from '../../utils/catalogSerializer.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from './shared.ts';
import { recordSyncEvent } from './syncEvents.ts';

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
    ...(row.kind === 'skill' && Array.isArray(row.attachedFiles) && row.attachedFiles.length > 0
      ? { attachedFiles: row.attachedFiles }
      : {}),
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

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
  const attachedFiles =
    data.kind === 'skill' && Array.isArray(data.attachedFiles) ? data.attachedFiles : [];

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
    ...(attachedFiles.length > 0 ? { attachedFiles } : {}),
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
          attachedFiles,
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
          attachedFiles,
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
  options?: { skipForeignOrNonSkill?: boolean; files?: ImportedCatalogFile[] },
) {
  return await db.transaction(async (tx) => {
    const saved: ReturnType<typeof mapDefinitionRow>[] = [];
    const skipped: string[] = [];
    const files: ReturnType<typeof formatBinaryFileApiRecord>[] = [];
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

      const attachedFiles =
        data.kind === 'skill' && Array.isArray(data.attachedFiles) ? data.attachedFiles : [];

      for (const file of options?.files?.filter((item) => item.skillId === data.id) ?? []) {
        const [existingFile] = await tx.select({ ownerId: binaryFiles.ownerId }).from(binaryFiles)
          .where(eq(binaryFiles.id, file.id)).limit(1);
        if (existingFile && existingFile.ownerId !== actorId) {
          throw new CatalogForbiddenError('Only the original author can replace a skill supporting file.');
        }
        const values = {
          ownerId: actorId, name: file.path, filename: file.filename,
          description: `Supporting file for ${data.name}`, mimeType: file.mimeType,
          sizeBytes: file.content.byteLength, content: file.content, tags: ['skill-supporting-file'],
          updatedAt: new Date(),
        };
        const [row] = await tx.insert(binaryFiles).values({ id: file.id, ...values })
          .onConflictDoUpdate({ target: binaryFiles.id, set: values }).returning();
        files.push(formatBinaryFileApiRecord(row));
        latestRevision = await recordSyncEvent(tx, {
          resourceType: 'binary_file', resourceId: row.id, action: 'upsert',
          contentHash: computeBinaryFileContentHash(row), actorId,
        });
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
        ...(attachedFiles.length > 0 ? { attachedFiles } : {}),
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
            attachedFiles,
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
            attachedFiles,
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

    return { saved, skipped, files, revision: latestRevision };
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
