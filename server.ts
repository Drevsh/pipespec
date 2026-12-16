import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiKeyRouter } from './src/server/apiKeyRoutes.ts';
import { createBinaryFileRouter } from './src/server/binaryFileRoutes.ts';
import { createCatalogV1Router } from './src/server/catalogV1Routes.ts';
import { createDemoSkillCatalogRouter } from './src/server/demoSkillCatalog.ts';
import { createAuthRouter } from './src/server/authRoutes.ts';
import { createWorkspaceScriptRouter } from './src/server/workspaceScriptRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const PORT =
  isProduction && process.env.PORT && process.env.PORT !== process.env.NGINX_PORT
    ? Number(process.env.PORT)
    : Number(process.env.DEFAULT_APP_PORT) || 3000;

async function startServer() {
  const app = express();
  const binaryFileRouter = createBinaryFileRouter();
  const workspaceScriptRouter = createWorkspaceScriptRouter();

  // Served CLI download scripts (Bash & PowerShell)
  app.use('/scripts', workspaceScriptRouter);
  app.use('/api/v1/scripts', workspaceScriptRouter);

  // API routes
  app.use('/api/auth', createAuthRouter());
  app.use('/api/binary-files', binaryFileRouter);
  app.use('/api/v1/binary-files', binaryFileRouter);
  app.use('/api/v1/api-keys', createApiKeyRouter());
  app.use('/api/v1', createCatalogV1Router());
  if (!isProduction) {
    app.use('/api/demo-skill-catalog', createDemoSkillCatalogRouter());
  }

  // Prevent unknown /api routes from falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PipeSpec server listening on http://0.0.0.0:${PORT}`);
    if (!isProduction) {
      console.log(`Demo skill catalog: http://localhost:${PORT}/api/demo-skill-catalog/`);
    }
  });
}

void startServer();
