import type { Response, Router } from 'express';
import { STARTER_DEFINITIONS } from '../../data/starterLibrary.ts';
import {
  deleteWorkflowCollectionById,
  getFullCatalogSnapshot,
  getWorkflowCollectionById,
  listWorkflowCollections,
  upsertWorkflowCollection,
} from '../../db/catalog.ts';
import { type AuthRequest, verifyOptionalReadAuth } from '../../middleware/auth.ts';
import { mergeCatalogWithStarters } from '../../utils/catalogSerializer.ts';
import { STARTER_MCP_SERVERS } from '../../utils/mcpConfig.ts';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from '../../utils/multiWorkflowExporter.ts';
import {
  isValidCatalogResourceId,
  normalizeCollectionWriteInput,
  parseExportHarnessParam,
  parseUpdatedAfter,
} from '../catalogApiHelpers.ts';
import { type CatalogRouteDeps, handleRouteError, sendCompiledBundle } from './routeHelpers.ts';

export function registerCollectionsRoutes(router: Router, { requireWrite, jsonBody }: CatalogRouteDeps) {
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
        if (
          selectedWorkflows.length !== collection.workflowIds.length ||
          extraDefinitions.length !== (collection.extraSkillIds || []).length ||
          extraAgents.length !== (collection.extraAgentIds || []).length ||
          extraMcpServers.length !== (collection.extraMcpServerIds || []).length ||
          extraBinaryFiles.length !== (collection.fileIds || []).length
        ) {
          res.status(400).json({
            error: 'Workspace contains unavailable resources. Restore or remove them before exporting.',
          });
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
          allBinaryFiles: merged.binaryFiles,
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
}
