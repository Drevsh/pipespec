import { asc, desc } from 'drizzle-orm';
import { db } from '../index.ts';
import {
  definitions,
  mcpServers,
  skillCatalogs,
  workflowCollections,
  workflows,
} from '../schema.ts';
import { listBinaryFiles } from '../binaryFiles.ts';
import { formatBinaryFileApiRecord } from '../../server/binaryFileApiHelpers.ts';
import {
  buildManifestEtag,
  computeBinaryFileContentHash,
  computeContentHash,
  type ManifestHashItem,
} from '../../server/catalogApiHelpers.ts';
import { mapCollectionRow } from './collections.ts';
import { mapDefinitionRow } from './definitions.ts';
import { mapMcpServerRow } from './mcpServers.ts';
import type { SyncManifestItem } from './shared.ts';
import { mapSkillCatalogRow } from './skillCatalogs.ts';
import { getLatestSyncRevision } from './syncEvents.ts';
import { mapWorkflowRow } from './workflows.ts';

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
