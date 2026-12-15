import express, { type Response, type Router } from 'express';
import {
  batchUpsertDefinitions,
  deleteDefinitionById,
  getDefinitionById,
  listDefinitions,
  upsertDefinition,
} from '../../db/catalog.ts';
import { type AuthRequest, verifyOptionalReadAuth } from '../../middleware/auth.ts';
import {
  isValidCatalogResourceId,
  normalizeDefinitionWriteInput,
  normalizeCatalogFileUploads,
  parseUpdatedAfter,
  VALID_DEFINITION_KINDS,
} from '../catalogApiHelpers.ts';
import { type CatalogRouteDeps, handleRouteError } from './routeHelpers.ts';

export function registerDefinitionsRoutes(router: Router, { requireWrite, jsonBody }: CatalogRouteDeps) {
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
    express.json({ limit: '30mb' }),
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
        const files = normalizeCatalogFileUploads(body.files, normalized);
        const result = await batchUpsertDefinitions(normalized, uid, {
          skipForeignOrNonSkill: true,
          files,
        });
        res.status(200).json({
          saved: result.saved,
          skipped: result.skipped,
          files: result.files,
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
}
