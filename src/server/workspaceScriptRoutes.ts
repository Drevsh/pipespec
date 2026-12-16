import express, { type Request, type Response } from 'express';
import {
  generateBashWorkspaceScript,
  generatePowerShellWorkspaceScript,
  resolveScriptOrigin,
} from './workspaceScriptGenerator.ts';

function isDownloadRequested(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

function resolveRequestOrigin(req: Request): string {
  return resolveScriptOrigin({
    configuredAppUrl: process.env.APP_URL,
    forwardedProto: req.headers['x-forwarded-proto'],
    forwardedHost: req.headers['x-forwarded-host'],
    protocol: req.protocol,
    host: req.get('host'),
  });
}

function sendScript(
  req: Request,
  res: Response,
  options: {
    filename: string;
    contentType: string;
    body: string;
  },
) {
  const disposition = isDownloadRequested(req.query.download) ? 'attachment' : 'inline';
  res.setHeader('Content-Type', options.contentType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${options.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(options.body);
}

export function createWorkspaceScriptRouter() {
  const router = express.Router();

  router.get('/download-workspace.sh', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    sendScript(req, res, {
      filename: 'download-workspace.sh',
      contentType: 'text/x-shellscript; charset=utf-8',
      body: generateBashWorkspaceScript(origin),
    });
  });

  router.get('/download-workspace.ps1', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    sendScript(req, res, {
      filename: 'download-workspace.ps1',
      contentType: 'text/plain; charset=utf-8',
      body: generatePowerShellWorkspaceScript(origin),
    });
  });

  return router;
}
