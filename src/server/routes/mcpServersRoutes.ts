import type { Response, Router } from 'express';
import {
  deleteMcpServerById,
  getMcpServerById,
  listMcpServers,
  upsertMcpServer,
} from '../../db/catalog.ts';
import { type AuthRequest, verifyOptionalReadAuth } from '../../middleware/auth.ts';
import {
  isValidCatalogResourceId,
  normalizeMcpServerWriteInput,
  parseUpdatedAfter,
} from '../catalogApiHelpers.ts';
import { type CatalogRouteDeps, handleRouteError } from './routeHelpers.ts';

export function registerMcpServersRoutes(router: Router, { requireWrite, jsonBody }: CatalogRouteDeps) {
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
}
