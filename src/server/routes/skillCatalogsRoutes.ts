import type { Response, Router } from 'express';
import {
  deleteSkillCatalogById,
  listSkillCatalogs,
  upsertSkillCatalog,
} from '../../db/catalog.ts';
import {
  catalogId,
  normalizeSkillCatalogUrl,
} from '../../features/skillCatalog/skillCatalog.ts';
import { type AuthRequest, verifyOptionalReadAuth } from '../../middleware/auth.ts';
import { isValidCatalogResourceId } from '../catalogApiHelpers.ts';
import { type CatalogRouteDeps, handleRouteError } from './routeHelpers.ts';

export function registerSkillCatalogsRoutes(router: Router, { requireWrite, jsonBody }: CatalogRouteDeps) {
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
}
