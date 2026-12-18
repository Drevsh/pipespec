import crypto from 'node:crypto';
import type { StoredBinaryFileMetadata } from '../db/binaryFiles.ts';
import {
  MAX_BINARY_FILE_BYTES,
  sanitizeBinaryFilename,
} from '../utils/binaryFiles.ts';

export const BINARY_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const MAX_BINARY_NAME_LENGTH = 200;
export const MAX_BINARY_DESCRIPTION_LENGTH = 2000;
export const MAX_BINARY_MIME_LENGTH = 128;
export const MAX_BINARY_TAGS = 30;
export const MAX_BINARY_TAG_LENGTH = 200;

export interface BinaryFileApiDto {
  id: string;
  ownerId: string;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  tags: string[];
  updatedAt: string;
}

export function isValidBinaryFileId(value: unknown): value is string {
  return typeof value === 'string' && BINARY_FILE_ID_REGEX.test(value);
}

export function generateServerBinaryFileId(): string {
  return `file-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function sanitizeBinaryFileText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function sanitizeMimeType(value: unknown): string {
  if (typeof value !== 'string') return 'application/octet-stream';
  // Strip control chars / header-splitting characters and parameters beyond basic MIME token
  const cleaned = value.replace(/[\r\n;]+.*$/s, '').trim();
  if (!cleaned || cleaned.length > MAX_BINARY_MIME_LENGTH) {
    return 'application/octet-stream';
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9!#$&^_.+-]*\/[a-zA-Z0-9][a-zA-Z0-9!#$&^_.+-]*$/.test(cleaned)) {
    return 'application/octet-stream';
  }
  return cleaned.toLowerCase();
}

export function parseBinaryFileTags(raw: unknown): string[] {
  let candidates: unknown[] = [];

  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          candidates = parsed;
        }
      } catch {
        candidates = trimmed.split(',');
      }
    } else {
      candidates = trimmed.split(',');
    }
  } else {
    return [];
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of candidates) {
    if (typeof item !== 'string') continue;
    const normalized = item
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .slice(0, MAX_BINARY_TAG_LENGTH);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= MAX_BINARY_TAGS) break;
  }
  return out;
}

export function buildBinaryFileContentUrl(fileId: string): string {
  return `/api/binary-files/${encodeURIComponent(fileId)}/content`;
}

export function buildCloudSqlStoragePath(fileId: string): string {
  return `cloudsql://binary_files/${fileId}`;
}

export function formatBinaryFileApiRecord(row: StoredBinaryFileMetadata): BinaryFileApiDto {
  const safeFilename = sanitizeBinaryFilename(row.filename || row.name || row.id);
  const safeSize = Math.max(0, Math.min(MAX_BINARY_FILE_BYTES, Math.round(row.sizeBytes || 0)));
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name || safeFilename,
    filename: safeFilename,
    description: row.description || '',
    mimeType: sanitizeMimeType(row.mimeType),
    sizeBytes: safeSize,
    storagePath: buildCloudSqlStoragePath(row.id),
    downloadUrl: buildBinaryFileContentUrl(row.id),
    tags: Array.isArray(row.tags) ? row.tags : [],
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : new Date().toISOString(),
  };
}

export function buildContentDispositionHeader(filename: string): string {
  const safe = sanitizeBinaryFilename(filename);
  const asciiFallback = safe.replace(/["\\\r\n]/g, '_');
  const encoded = encodeURIComponent(safe);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export interface BinaryFileReplacementFieldsResult {
  ok: true;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  tags: string[];
}

export type BinaryFileReplacementFieldsOutcome =
  | BinaryFileReplacementFieldsResult
  | { ok: false; error: string };

/**
 * Resolves metadata fields for a `PUT /api/binary-files/:id` file replacement.
 * Explicit fields override existing values (with an explicitly empty `name` rejected);
 * omitted fields preserve existing metadata.
 */
export function resolveBinaryFileReplacementFields(params: {
  existing: Pick<StoredBinaryFileMetadata, 'name' | 'filename' | 'description' | 'tags'>;
  body: Record<string, unknown>;
  uploadedFilename: string;
  uploadedMimeType: string;
}): BinaryFileReplacementFieldsOutcome {
  const { existing, body, uploadedFilename, uploadedMimeType } = params;

  const hasName = Object.prototype.hasOwnProperty.call(body, 'name') && body.name !== undefined;
  const resolvedName = hasName
    ? sanitizeBinaryFileText(body.name, MAX_BINARY_NAME_LENGTH)
    : existing.name;
  if (!resolvedName) {
    return { ok: false, error: 'Display name is required.' };
  }

  const hasDescription =
    Object.prototype.hasOwnProperty.call(body, 'description') && body.description !== undefined;
  const resolvedDescription = hasDescription
    ? sanitizeBinaryFileText(body.description, MAX_BINARY_DESCRIPTION_LENGTH)
    : existing.description;

  const hasTags = Object.prototype.hasOwnProperty.call(body, 'tags') && body.tags !== undefined;
  const resolvedTags = hasTags ? parseBinaryFileTags(body.tags) : existing.tags;

  const filename = sanitizeBinaryFilename(uploadedFilename || existing.filename || 'attachment.bin');
  const mimeType = sanitizeMimeType(body.mimeType || uploadedMimeType);

  return {
    ok: true,
    name: resolvedName,
    filename,
    description: resolvedDescription,
    mimeType,
    tags: resolvedTags,
  };
}
