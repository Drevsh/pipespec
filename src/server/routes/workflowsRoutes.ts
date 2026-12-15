import type { Response, Router } from 'express';
import { STARTER_DEFINITIONS } from '../../data/starterLibrary.ts';
import {
  deleteWorkflowById,
  getFullCatalogSnapshot,
  getWorkflowById,
  listWorkflows,
  upsertWorkflow,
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
  normalizeWorkflowWriteInput,
  parseExportHarnessParam,
  parseUpdatedAfter,
} from '../catalogApiHelpers.ts';
import { type CatalogRouteDeps, handleRouteError, sendCompiledBundle } from './routeHelpers.ts';

export function registerWorkflowsRoutes(router: Router, { requireWrite, jsonBody }: CatalogRouteDeps) {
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
        allBinaryFiles: merged.binaryFiles,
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
}
