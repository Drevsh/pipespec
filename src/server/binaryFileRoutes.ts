import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import {
  createBinaryFile,
  deleteBinaryFileById,
  getBinaryFileContentById,
  getBinaryFileMetadataById,
  listBinaryFiles,
  updateBinaryFileContent,
  updateBinaryFileMetadata,
} from '../db/binaryFiles.ts';
import { recordStandaloneSyncEvent } from '../db/catalog.ts';
import { requireAuth, verifyOptionalReadAuth } from '../middleware/auth.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { computeBinaryFileContentHash } from './catalogApiHelpers.ts';
import {
  deriveBinaryDisplayName,
  MAX_BINARY_FILE_BYTES,
  MAX_BINARY_FILE_LABEL,
  sanitizeBinaryFilename,
} from '../utils/binaryFiles.ts';
import {
  buildContentDispositionHeader,
  formatBinaryFileApiRecord,
  generateServerBinaryFileId,
  isValidBinaryFileId,
  MAX_BINARY_DESCRIPTION_LENGTH,
  MAX_BINARY_NAME_LENGTH,
  parseBinaryFileTags,
  resolveBinaryFileReplacementFields,
  sanitizeBinaryFileText,
  sanitizeMimeType,
} from './binaryFileApiHelpers.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_BINARY_FILE_BYTES,
    files: 1,
    fields: 10,
    fieldSize: 64 * 1024,
  },
});

export function createBinaryFileRouter() {
  const router = express.Router();

  // Public catalog read: list all binary file metadata (without bytea payloads)
  router.get('/', verifyOptionalReadAuth, async (_req: Request, res: Response) => {
    try {
      const rows = await listBinaryFiles();
      res.status(200).json({
        files: rows.map(formatBinaryFileApiRecord),
      });
    } catch (error) {
      console.error('GET /api/binary-files failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load binary files.',
      });
    }
  });

  // Public binary download: stream raw bytes from Cloud SQL with strict download headers
  router.get('/:id/content', verifyOptionalReadAuth, async (req: Request, res: Response) => {
    const fileId = req.params.id;
    if (!isValidBinaryFileId(fileId)) {
      res.status(400).json({ error: 'Invalid binary file ID.' });
      return;
    }

    try {
      const record = await getBinaryFileContentById(fileId);
      if (!record) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      res.setHeader('Content-Type', sanitizeMimeType(record.mimeType));
      res.setHeader('Content-Length', String(record.content.byteLength));
      res.setHeader('Content-Disposition', buildContentDispositionHeader(record.filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', 'sandbox');
      res.setHeader('Cache-Control', 'public, no-cache');
      res.status(200).send(record.content);
    } catch (error) {
      console.error(`GET /api/binary-files/${fileId}/content failed:`, error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to download binary file.',
      });
    }
  });

  // Authenticated upload: store binary bytes + metadata atomically in Cloud SQL
  router.post('/', requireAuth, (req: AuthRequest, res: Response) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the ${MAX_BINARY_FILE_LABEL} upload limit.`,
          });
          return;
        }
        const message =
          uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload payload.';
        res.status(400).json({ error: message });
        return;
      }

      const file = req.file;
      if (!file || !Buffer.isBuffer(file.buffer)) {
        res.status(400).json({ error: 'No file was provided in the upload request.' });
        return;
      }

      if (file.buffer.byteLength > MAX_BINARY_FILE_BYTES) {
        res.status(413).json({
          error: `File exceeds the ${MAX_BINARY_FILE_LABEL} upload limit.`,
        });
        return;
      }

      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const sanitizedFilename = sanitizeBinaryFilename(file.originalname || 'attachment.bin');
      const requestedName = sanitizeBinaryFileText(body.name, MAX_BINARY_NAME_LENGTH);
      const displayName = requestedName || deriveBinaryDisplayName(sanitizedFilename);
      const description = sanitizeBinaryFileText(body.description, MAX_BINARY_DESCRIPTION_LENGTH);
      const mimeType = sanitizeMimeType(body.mimeType || file.mimetype);
      const tags = parseBinaryFileTags(body.tags);
      const fileId = generateServerBinaryFileId();

      try {
        const created = await createBinaryFile({
          id: fileId,
          ownerId: uid,
          name: displayName,
          filename: sanitizedFilename,
          description,
          mimeType,
          sizeBytes: file.buffer.byteLength,
          tags,
          content: file.buffer,
        });

        await recordStandaloneSyncEvent({
          resourceType: 'binary_file',
          resourceId: created.id,
          action: 'upsert',
          contentHash: computeBinaryFileContentHash(created),
          actorId: uid,
        });

        res.status(201).json({
          file: formatBinaryFileApiRecord(created),
        });
      } catch (error) {
        console.error('POST /api/binary-files failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to store binary file.',
        });
      }
    });
  });

  // Authenticated metadata update (owner only)
  router.patch('/:id', requireAuth, express.json({ limit: '64kb' }), async (req: AuthRequest, res: Response) => {
    const fileId = req.params.id;
    if (!isValidBinaryFileId(fileId)) {
      res.status(400).json({ error: 'Invalid binary file ID.' });
      return;
    }

    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    try {
      const existing = await getBinaryFileMetadataById(fileId);
      if (!existing) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (existing.ownerId !== uid) {
        res.status(403).json({ error: 'Only the original uploader can edit this file.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = sanitizeBinaryFileText(body.name, MAX_BINARY_NAME_LENGTH);
      if (!name) {
        res.status(400).json({ error: 'Display name is required.' });
        return;
      }
      const description = sanitizeBinaryFileText(body.description, MAX_BINARY_DESCRIPTION_LENGTH);
      const tags = parseBinaryFileTags(body.tags);

      const updated = await updateBinaryFileMetadata(fileId, {
        name,
        description,
        tags,
      });

      if (!updated) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      await recordStandaloneSyncEvent({
        resourceType: 'binary_file',
        resourceId: updated.id,
        action: 'upsert',
        contentHash: computeBinaryFileContentHash(updated),
        actorId: uid,
      });

      res.status(200).json({
        file: formatBinaryFileApiRecord(updated),
      });
    } catch (error) {
      console.error(`PATCH /api/binary-files/${fileId} failed:`, error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update file details.',
      });
    }
  });

  // Authenticated binary replacement (owner only): replaces stored bytes + metadata atomically
  router.put('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const fileId = req.params.id;
    if (!isValidBinaryFileId(fileId)) {
      res.status(400).json({ error: 'Invalid binary file ID.' });
      return;
    }

    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    let existing;
    try {
      existing = await getBinaryFileMetadataById(fileId);
    } catch (error) {
      console.error(`PUT /api/binary-files/${fileId} lookup failed:`, error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to look up binary file.',
      });
      return;
    }

    if (!existing) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    if (existing.ownerId !== uid) {
      res.status(403).json({ error: 'Only the original uploader can update this file.' });
      return;
    }

    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the ${MAX_BINARY_FILE_LABEL} upload limit.`,
          });
          return;
        }
        const message =
          uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload payload.';
        res.status(400).json({ error: message });
        return;
      }

      const file = req.file;
      if (!file || !Buffer.isBuffer(file.buffer)) {
        res.status(400).json({ error: 'No replacement file was provided in the request.' });
        return;
      }

      if (file.buffer.byteLength > MAX_BINARY_FILE_BYTES) {
        res.status(413).json({
          error: `File exceeds the ${MAX_BINARY_FILE_LABEL} upload limit.`,
        });
        return;
      }

      const resolved = resolveBinaryFileReplacementFields({
        existing,
        body: (req.body ?? {}) as Record<string, unknown>,
        uploadedFilename: file.originalname || '',
        uploadedMimeType: file.mimetype || '',
      });
      if (!resolved.ok) {
        res.status(400).json({ error: resolved.error });
        return;
      }

      try {
        const updated = await updateBinaryFileContent(fileId, {
          name: resolved.name,
          filename: resolved.filename,
          description: resolved.description,
          mimeType: resolved.mimeType,
          sizeBytes: file.buffer.byteLength,
          tags: resolved.tags,
          content: file.buffer,
        });

        if (!updated) {
          res.status(404).json({ error: 'File not found.' });
          return;
        }

        await recordStandaloneSyncEvent({
          resourceType: 'binary_file',
          resourceId: updated.id,
          action: 'upsert',
          contentHash: computeBinaryFileContentHash(updated),
          actorId: uid,
        });

        res.status(200).json({
          file: formatBinaryFileApiRecord(updated),
        });
      } catch (error) {
        console.error(`PUT /api/binary-files/${fileId} failed:`, error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to replace binary file.',
        });
      }
    });
  });

  // Authenticated delete (owner only)
  router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const fileId = req.params.id;
    if (!isValidBinaryFileId(fileId)) {
      res.status(400).json({ error: 'Invalid binary file ID.' });
      return;
    }

    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    try {
      const existing = await getBinaryFileMetadataById(fileId);
      if (!existing) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (existing.ownerId !== uid) {
        res.status(403).json({ error: 'Only the original uploader can delete this file.' });
        return;
      }

      await deleteBinaryFileById(fileId);
      await recordStandaloneSyncEvent({
        resourceType: 'binary_file',
        resourceId: fileId,
        action: 'delete',
        contentHash: null,
        actorId: uid,
      });
      res.status(200).json({ deleted: true, id: fileId });
    } catch (error) {
      console.error(`DELETE /api/binary-files/${fileId} failed:`, error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete binary file.',
      });
    }
  });

  return router;
}
