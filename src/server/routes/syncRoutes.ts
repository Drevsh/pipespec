import type { Response, Router } from 'express';
import {
  getFullCatalogSnapshot,
  getSyncManifest,
  listSyncEventsSince,
} from '../../db/catalog.ts';
import { type AuthRequest, verifyOptionalReadAuth } from '../../middleware/auth.ts';
import {
  matchesIfNoneMatch,
  parseSinceRevision,
  parseSyncLimit,
} from '../catalogApiHelpers.ts';
import { handleRouteError } from './routeHelpers.ts';

export function registerSyncRoutes(router: Router) {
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
}
