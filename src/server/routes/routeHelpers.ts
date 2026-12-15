import type { RequestHandler, Response } from 'express';
import JSZip from 'jszip';
import { getBinaryFileContentById } from '../../db/binaryFiles.ts';
import { CatalogForbiddenError, CatalogNotFoundError } from '../../db/catalog.ts';
import { slugify } from '../../utils/markdownParser.ts';
import type { buildMultiWorkflowExportManifest } from '../../utils/multiWorkflowExporter.ts';
import { NetworkPolicyError } from '../../utils/networkPolicy.ts';
import type { parseExportHarnessParam } from '../catalogApiHelpers.ts';

export interface CatalogRouteDeps {
  requireWrite: RequestHandler;
  jsonBody: RequestHandler;
}

export function handleRouteError(res: Response, error: unknown, fallbackMessage: string) {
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

export async function sendCompiledBundle(params: {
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
        if (!binaryRecord) throw new CatalogNotFoundError(`Bundle file "${entry.path}" is missing. Fetch the catalog again.`);
        zip.file(entry.path, binaryRecord.content);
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
