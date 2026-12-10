import express from 'express';
import type { Response } from 'express';
import JSZip from 'jszip';
import { STARTER_DEFINITIONS } from '../data/starterLibrary.ts';
import { STARTER_MCP_SERVERS } from '../utils/mcpConfig.ts';
import { getBinaryFileContentById } from '../db/binaryFiles.ts';
import {
  batchUpsertDefinitions,
  CatalogForbiddenError,
  CatalogNotFoundError,
  deleteDefinitionById,
  deleteMcpServerById,
  deleteSkillCatalogById,
  deleteWorkflowById,
  deleteWorkflowCollectionById,
  getDefinitionById,
  getFullCatalogSnapshot,
  getMcpServerById,
  getSyncManifest,
  getWorkflowById,
  getWorkflowCollectionById,
  listDefinitions,
  listMcpServers,
  listSkillCatalogs,
  listSyncEventsSince,
  listWorkflowCollections,
  listWorkflows,
  upsertDefinition,
  upsertMcpServer,
  upsertSkillCatalog,
  upsertWorkflow,
  upsertWorkflowCollection,
} from '../db/catalog.ts';
import {
  catalogId,
  normalizeSkillCatalogUrl,
} from '../features/skillCatalog/skillCatalog.ts';
import {
  type AuthRequest,
  requirePrincipal,
  verifyOptionalReadAuth,
} from '../middleware/auth.ts';
import { mergeCatalogWithStarters } from '../utils/firestoreSerializer.ts';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from '../utils/multiWorkflowExporter.ts';
import { NetworkPolicyError } from '../utils/networkPolicy.ts';
import { slugify } from '../utils/markdownParser.ts';
import {
  isValidCatalogResourceId,
  matchesIfNoneMatch,
  normalizeCollectionWriteInput,
  normalizeDefinitionWriteInput,
  normalizeMcpServerWriteInput,
  normalizeWorkflowWriteInput,
  parseExportHarnessParam,
  parseSinceRevision,
  parseSyncLimit,
  parseUpdatedAfter,
  VALID_DEFINITION_KINDS,
} from './catalogApiHelpers.ts';

function handleRouteError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof CatalogForbiddenError) {
    res.status(403).json({ error: error.message });
    return;
  }
  if (error instanceof CatalogNotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof NetworkPolicyError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof Error && error.message && !error.message.includes('Failed to')) {
    // Validation errors raised by normalizers
    if (
      error.message.includes('required') ||
      error.message.includes('Invalid') ||
      error.message.includes('Cannot publish') ||
      error.message.includes('Catalog URL') ||
      error.message.includes('Enter a valid')
    ) {
      res.status(400).json({ error: error.message });
      return;
    }
  }
  console.error(`${fallbackMessage}:`, error);
  res.status(500).json({ error: fallbackMessage });
}

async function sendCompiledBundle(params: {
  res: Response;
  format: string;
  harness: ReturnType<typeof parseExportHarnessParam>;
  archiveSlug: string;
  revision: number;
  manifest: ReturnType<typeof buildMultiWorkflowExportManifest>;
}) {
  const { res, format, harness, archiveSlug, revision, manifest } = params;

  res.setHeader('X-PipeSpec-Revision', String(revision));

  if (format === 'zip') {
    const zip = new JSZip();
    for (const entry of manifest.entries) {
      if (entry.isBinary && entry.binaryFileId) {
        const binaryRecord = await getBinaryFileContentById(entry.binaryFileId);
        if (binaryRecord) {
          zip.file(entry.path, binaryRecord.content);
        }
      } else {
        zip.file(entry.path, entry.content);
      }
    }
    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const safeArchiveName = `${slugify(archiveSlug || 'pipespec-bundle')}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', String(zipBuffer.byteLength));
    res.setHeader('Content-Disposition', `attachment; filename="${safeArchiveName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(zipBuffer);
    return;
  }

  res.status(200).json({
    revision,
    harness,
    summary: manifest.summary,
    workflows: manifest.workflows,
    harnessMismatches: manifest.harnessMismatches,
    mcpHarnessWarnings: manifest.mcpHarnessWarnings,
    files: manifest.entries.map((entry) => ({
      path: entry.path,
      category: entry.category,
      sizeBytes: entry.sizeBytes,
      isBinary: Boolean(entry.isBinary),
      ...(entry.isBinary
        ? {
            binaryFileId: entry.binaryFileId,
            mimeType: entry.mimeType,
            downloadUrl: entry.downloadUrl,
          }
        : {
            content: entry.content,
          }),
    })),
  });
}

export function createCatalogV1Router() {
  const router = express.Router();
  const requireWrite = requirePrincipal({ scope: 'write:catalog' });
  const jsonBody = express.json({ limit: '2mb' });

  // -------------------------------------------------------------------------
  // Full Catalog Snapshot & Sync Endpoints
  // -------------------------------------------------------------------------

  router.get('/catalog', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const snapshot = await getFullCatalogSnapshot();
      res.setHeader('ETag', snapshot.etag);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-PipeSpec-Revision', String(snapshot.revision));

      if (matchesIfNoneMatch(req.headers['if-none-match'], snapshot.etag)) {
        res.status(304).end();
        return;
      }

      res.status(200).json(snapshot);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load shared catalog');
    }
  });

  router.get('/sync/manifest', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const manifest = await getSyncManifest();
      res.setHeader('ETag', manifest.etag);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-PipeSpec-Revision', String(manifest.revision));

      if (matchesIfNoneMatch(req.headers['if-none-match'], manifest.etag)) {
        res.status(304).end();
        return;
      }

      res.status(200).json(manifest);
    } catch (error) {
      handleRouteError(res, error, 'Failed to build sync manifest');
    }
  });

  router.get('/sync/changes', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sinceRevision = parseSinceRevision(req.query.sinceRevision);
      const limit = parseSyncLimit(req.query.limit);
      const result = await listSyncEventsSince(sinceRevision, limit);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-PipeSpec-Revision', String(result.latestRevision));
      res.status(200).json({
        sinceRevision,
        latestRevision: result.latestRevision,
        hasMore: result.hasMore,
        events: result.events,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load sync changes');
    }
  });

  // -------------------------------------------------------------------------
  // Definitions (agents, skills, stations, workflow policies)
  // -------------------------------------------------------------------------

  router.get('/definitions', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const kindRaw = typeof req.query.kind === 'string' ? req.query.kind.trim() : undefined;
      if (kindRaw && !VALID_DEFINITION_KINDS.includes(kindRaw as (typeof VALID_DEFINITION_KINDS)[number])) {
        res.status(400).json({ error: 'Invalid definition kind filter.' });
        return;
      }
      const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
      const items = await listDefinitions({ kind: kindRaw, updatedAfter });
      res.status(200).json({ definitions: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to list definitions');
    }
  });

  router.get('/definitions/:id', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid definition ID.' });
      return;
    }
    try {
      const item = await getDefinitionById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Definition not found.' });
        return;
      }
      res.status(200).json({ definition: item });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load definition');
    }
  });

  router.post('/definitions', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    try {
      const payload = normalizeDefinitionWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
      );
      const result = await upsertDefinition(payload, uid);
      res.status(result.created ? 201 : 200).json({
        definition: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save definition');
    }
  });

  router.put('/definitions/:id', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid definition ID.' });
      return;
    }
    try {
      const payload = normalizeDefinitionWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
        req.params.id,
      );
      const result = await upsertDefinition(payload, uid);
      res.status(result.created ? 201 : 200).json({
        definition: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save definition');
    }
  });

  router.post('/definitions/batch', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body.definitions) || body.definitions.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty "definitions" array.' });
      return;
    }
    if (body.definitions.length > 200) {
      res.status(400).json({ error: 'Batch upload is limited to 200 definitions per request.' });
      return;
    }
    try {
      const normalized = body.definitions.map((item) =>
        normalizeDefinitionWriteInput((item ?? {}) as Record<string, unknown>, uid),
      );
      const result = await batchUpsertDefinitions(normalized, uid);
      res.status(200).json({
        definitions: result.saved,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to batch save definitions');
    }
  });

  router.post(
    '/definitions/import-catalog-skills',
    requireWrite,
    jsonBody,
    async (req: AuthRequest, res: Response) => {
      const uid = req.authPrincipal?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!Array.isArray(body.definitions)) {
        res.status(400).json({ error: 'Provide a "definitions" array.' });
        return;
      }
      if (body.definitions.length > 200) {
        res.status(400).json({ error: 'Catalog import is limited to 200 skills per request.' });
        return;
      }
      try {
        const normalized = body.definitions.map((item) =>
          normalizeDefinitionWriteInput(
            { ...((item ?? {}) as Record<string, unknown>), kind: 'skill' },
            uid,
          ),
        );
        const result = await batchUpsertDefinitions(normalized, uid, {
          skipForeignOrNonSkill: true,
        });
        res.status(200).json({
          saved: result.saved,
          skipped: result.skipped,
          revision: result.revision,
        });
      } catch (error) {
        handleRouteError(res, error, 'Failed to import catalog skills');
      }
    },
  );

  router.delete('/definitions/:id', requireWrite, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid definition ID.' });
      return;
    }
    try {
      const result = await deleteDefinitionById(req.params.id, uid);
      res.status(200).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete definition');
    }
  });

  // -------------------------------------------------------------------------
  // MCP Servers
  // -------------------------------------------------------------------------

  router.get('/mcp-servers', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
      const items = await listMcpServers(updatedAfter);
      res.status(200).json({ mcpServers: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to list MCP servers');
    }
  });

  router.get('/mcp-servers/:id', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid MCP server ID.' });
      return;
    }
    try {
      const item = await getMcpServerById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'MCP server not found.' });
        return;
      }
      res.status(200).json({ mcpServer: item });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load MCP server');
    }
  });

  router.post('/mcp-servers', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    try {
      const payload = normalizeMcpServerWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
      );
      const result = await upsertMcpServer(payload, uid);
      res.status(result.created ? 201 : 200).json({
        mcpServer: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save MCP server');
    }
  });

  router.put('/mcp-servers/:id', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid MCP server ID.' });
      return;
    }
    try {
      const payload = normalizeMcpServerWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
        req.params.id,
      );
      const result = await upsertMcpServer(payload, uid);
      res.status(result.created ? 201 : 200).json({
        mcpServer: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save MCP server');
    }
  });

  router.delete('/mcp-servers/:id', requireWrite, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid MCP server ID.' });
      return;
    }
    try {
      const result = await deleteMcpServerById(req.params.id, uid);
      res.status(200).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete MCP server');
    }
  });

  // -------------------------------------------------------------------------
  // Workflows & Compiled Bundle Export
  // -------------------------------------------------------------------------

  router.get('/workflows', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
      const items = await listWorkflows(updatedAfter);
      res.status(200).json({ workflows: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to list workflows');
    }
  });

  router.get('/workflows/:id', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid workflow ID.' });
      return;
    }
    try {
      const item = await getWorkflowById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }
      res.status(200).json({ workflow: item });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load workflow');
    }
  });

  router.get('/workflows/:id/bundle', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid workflow ID.' });
      return;
    }
    try {
      const snapshot = await getFullCatalogSnapshot();
      const merged = mergeCatalogWithStarters({
        starterDefinitions: STARTER_DEFINITIONS,
        starterMcpServers: STARTER_MCP_SERVERS,
        remoteDefinitionDocs: snapshot.definitions,
        remoteMcpServerDocs: snapshot.mcpServers,
        remoteWorkflowDocs: snapshot.workflows,
        remoteBinaryFileDocs: snapshot.binaryFiles as unknown as Record<string, unknown>[],
        remoteCollectionDocs: snapshot.workflowCollections,
      });

      const targetWorkflow = merged.workflows.find((w) => w.id === req.params.id);
      if (!targetWorkflow) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }

      const defaultHarness = resolveRecommendedExportHarness([targetWorkflow]);
      const harness = parseExportHarnessParam(req.query.harness, defaultHarness);
      const format = typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : 'json';

      const manifest = buildMultiWorkflowExportManifest([targetWorkflow], {
        harness,
        includePipelineJson: true,
      });

      await sendCompiledBundle({
        res,
        format,
        harness,
        archiveSlug: targetWorkflow.state.workflow.slug || targetWorkflow.id,
        revision: snapshot.revision,
        manifest,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to compile workflow bundle');
    }
  });

  router.post('/workflows', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    try {
      const payload = normalizeWorkflowWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
      );
      const result = await upsertWorkflow(payload, uid);
      res.status(result.created ? 201 : 200).json({
        workflow: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save workflow');
    }
  });

  router.put('/workflows/:id', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid workflow ID.' });
      return;
    }
    try {
      const payload = normalizeWorkflowWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
        req.params.id,
      );
      const result = await upsertWorkflow(payload, uid);
      res.status(result.created ? 201 : 200).json({
        workflow: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save workflow');
    }
  });

  router.delete('/workflows/:id', requireWrite, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid workflow ID.' });
      return;
    }
    try {
      const result = await deleteWorkflowById(req.params.id, uid);
      res.status(200).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete workflow');
    }
  });

  // -------------------------------------------------------------------------
  // Workflow Collections & Compiled Bundle Export
  // -------------------------------------------------------------------------

  router.get('/collections', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    try {
      const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
      const items = await listWorkflowCollections(updatedAfter);
      res.status(200).json({ collections: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to list workflow collections');
    }
  });

  router.get('/collections/:id', verifyOptionalReadAuth, async (req: AuthRequest, res: Response) => {
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid collection ID.' });
      return;
    }
    try {
      const item = await getWorkflowCollectionById(req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Collection not found.' });
        return;
      }
      res.status(200).json({ collection: item });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load workflow collection');
    }
  });

  router.get(
    '/collections/:id/bundle',
    verifyOptionalReadAuth,
    async (req: AuthRequest, res: Response) => {
      if (!isValidCatalogResourceId(req.params.id)) {
        res.status(400).json({ error: 'Invalid collection ID.' });
        return;
      }
      try {
        const snapshot = await getFullCatalogSnapshot();
        const merged = mergeCatalogWithStarters({
          starterDefinitions: STARTER_DEFINITIONS,
          starterMcpServers: STARTER_MCP_SERVERS,
          remoteDefinitionDocs: snapshot.definitions,
          remoteMcpServerDocs: snapshot.mcpServers,
          remoteWorkflowDocs: snapshot.workflows,
          remoteBinaryFileDocs: snapshot.binaryFiles as unknown as Record<string, unknown>[],
          remoteCollectionDocs: snapshot.workflowCollections,
        });

        const collection = merged.workflowCollections.find((c) => c.id === req.params.id);
        if (!collection) {
          res.status(404).json({ error: 'Collection not found.' });
          return;
        }

        const wfMap = new Map(merged.workflows.map((w) => [w.id, w]));
        const selectedWorkflows = collection.workflowIds
          .map((id) => wfMap.get(id))
          .filter((w): w is NonNullable<typeof w> => Boolean(w));


        const defMap = new Map(merged.definitions.map((d) => [d.id, d]));
        const mcpMap = new Map(merged.mcpServers.map((m) => [m.id, m]));
        const extraDefinitions = (collection.extraSkillIds ?? [])
          .map((id) => defMap.get(id))
          .filter((d): d is NonNullable<typeof d> => d?.kind === 'skill');
        const extraAgents = (collection.extraAgentIds ?? [])
          .map((id) => defMap.get(id))
          .filter((d): d is NonNullable<typeof d> => d?.kind === 'agent');
        const extraMcpServers = (collection.extraMcpServerIds ?? [])
          .map((id) => mcpMap.get(id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m));
        const fileMap = new Map(merged.binaryFiles.map((file) => [file.id, file]));
        const extraBinaryFiles = (collection.fileIds ?? [])
          .map((id) => fileMap.get(id))
          .filter((file): file is NonNullable<typeof file> => Boolean(file));
        if (selectedWorkflows.length !== collection.workflowIds.length ||
          extraDefinitions.length !== (collection.extraSkillIds || []).length ||
          extraAgents.length !== (collection.extraAgentIds || []).length ||
          extraMcpServers.length !== (collection.extraMcpServerIds || []).length ||
          extraBinaryFiles.length !== (collection.fileIds || []).length) {
          res.status(400).json({ error: 'Workspace contains unavailable resources. Restore or remove them before exporting.' });
          return;
        }

        const defaultHarness =
          collection.preferredHarness && collection.preferredHarness !== 'auto'
            ? collection.preferredHarness
            : resolveRecommendedExportHarness(selectedWorkflows);
        const harness = parseExportHarnessParam(req.query.harness, defaultHarness);
        const format =
          typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : 'json';

        const manifest = buildMultiWorkflowExportManifest(selectedWorkflows, {
          harness,
          includePipelineJson: true,
          collectionName: collection.name,
          collectionDescription: collection.description,
          extraDefinitions: [...extraDefinitions, ...extraAgents],
          extraMcpServers,
          extraBinaryFiles,
        });

        await sendCompiledBundle({
          res,
          format,
          harness,
          archiveSlug: collection.slug || collection.name || collection.id,
          revision: snapshot.revision,
          manifest,
        });
      } catch (error) {
        handleRouteError(res, error, 'Failed to compile collection bundle');
      }
    },
  );

  router.post('/collections', requireWrite, jsonBody, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    try {
      const payload = normalizeCollectionWriteInput(
        (req.body ?? {}) as Record<string, unknown>,
        uid,
      );
      const result = await upsertWorkflowCollection(payload, uid);
      res.status(result.created ? 201 : 200).json({
        collection: result.item,
        revision: result.revision,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save workflow collection');
    }
  });

  router.put(
    '/collections/:id',
    requireWrite,
    jsonBody,
    async (req: AuthRequest, res: Response) => {
      const uid = req.authPrincipal?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (!isValidCatalogResourceId(req.params.id)) {
        res.status(400).json({ error: 'Invalid collection ID.' });
        return;
      }
      try {
        const payload = normalizeCollectionWriteInput(
          (req.body ?? {}) as Record<string, unknown>,
          uid,
          req.params.id,
        );
        const result = await upsertWorkflowCollection(payload, uid);
        res.status(result.created ? 201 : 200).json({
          collection: result.item,
          revision: result.revision,
        });
      } catch (error) {
        handleRouteError(res, error, 'Failed to save workflow collection');
      }
    },
  );

  router.delete('/collections/:id', requireWrite, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid collection ID.' });
      return;
    }
    try {
      const result = await deleteWorkflowCollectionById(req.params.id, uid);
      res.status(200).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete workflow collection');
    }
  });

  // -------------------------------------------------------------------------
  // Skill Catalogs
  // -------------------------------------------------------------------------

  router.get('/skill-catalogs', verifyOptionalReadAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const items = await listSkillCatalogs();
      res.status(200).json({ skillCatalogs: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to list skill catalogs');
    }
  });

  router.post(
    '/skill-catalogs',
    requireWrite,
    jsonBody,
    async (req: AuthRequest, res: Response) => {
      const uid = req.authPrincipal?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.url !== 'string' || !body.url.trim()) {
        res.status(400).json({ error: 'Enter a valid HTTP or HTTPS catalog URL.' });
        return;
      }
      try {
        const normalizedUrl = normalizeSkillCatalogUrl(body.url);
        const id = await catalogId(normalizedUrl);
        const result = await upsertSkillCatalog(id, normalizedUrl, uid);
        res.status(result.created ? 201 : 200).json({
          skillCatalog: result.item,
          revision: result.revision,
        });
      } catch (error) {
        handleRouteError(res, error, 'Failed to save skill catalog');
      }
    },
  );

  router.delete('/skill-catalogs/:id', requireWrite, async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isValidCatalogResourceId(req.params.id)) {
      res.status(400).json({ error: 'Invalid skill catalog ID.' });
      return;
    }
    try {
      const result = await deleteSkillCatalogById(req.params.id, uid);
      res.status(200).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete skill catalog');
    }
  });

  return router;
}
