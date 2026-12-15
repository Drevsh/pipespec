import express from 'express';
import { requirePrincipal } from '../middleware/auth.ts';
import { registerCollectionsRoutes } from './routes/collectionsRoutes.ts';
import { registerDefinitionsRoutes } from './routes/definitionsRoutes.ts';
import { registerMcpServersRoutes } from './routes/mcpServersRoutes.ts';
import { registerSkillCatalogsRoutes } from './routes/skillCatalogsRoutes.ts';
import { registerSyncRoutes } from './routes/syncRoutes.ts';
import { registerWorkflowsRoutes } from './routes/workflowsRoutes.ts';

export function createCatalogV1Router() {
  const router = express.Router();
  const deps = {
    requireWrite: requirePrincipal({ scope: 'write:catalog' }),
    jsonBody: express.json({ limit: '2mb' }),
  };

  registerSyncRoutes(router);
  registerDefinitionsRoutes(router, deps);
  registerMcpServersRoutes(router, deps);
  registerWorkflowsRoutes(router, deps);
  registerCollectionsRoutes(router, deps);
  registerSkillCatalogsRoutes(router, deps);

  return router;
}
