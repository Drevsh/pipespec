import type { BinaryFileAsset, PipelineState } from '../types/pipeline.ts';

export const MAX_BINARY_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_BINARY_FILE_LABEL = '10 MB';
export const MAX_BINARY_FILENAME_LENGTH = 160;

export type BinaryFileValidationResult =
  | {
      valid: true;
      sanitizedFilename: string;
      mimeType: string;
    }
  | {
      valid: false;
      error: string;
    };

export function formatBinaryFileSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Strips directory components / path traversal segments and replaces unsafe
 * characters while preserving the file extension so exported archive paths
 * under `files/` remain portable across macOS, Linux, and Windows.
 */
export function sanitizeBinaryFilename(rawName: string): string {
  const trimmed = (rawName || '').trim();
  // Take only the trailing path segment if a directory path was supplied
  const segments = trimmed.split(/[/\\]+/).filter(Boolean);
  let base = segments.length > 0 ? segments[segments.length - 1] : '';

  // Remove leading dots (prevents hidden dotfiles or `.` / `..` traversal)
  base = base.replace(/^\.+/, '');

  // Replace whitespace and unsafe characters while keeping letters, digits, dots, underscores, hyphens
  base = base
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-+\./g, '.')
    .replace(/^[-.]+|[-.]+$/g, '');

  if (!base) {
    return 'attachment.bin';
  }

  if (base.length <= MAX_BINARY_FILENAME_LENGTH) {
    return base;
  }

  const lastDot = base.lastIndexOf('.');
  if (lastDot > 0 && lastDot < base.length - 1) {
    const ext = base.slice(lastDot).slice(0, 24);
    const stemMax = Math.max(1, MAX_BINARY_FILENAME_LENGTH - ext.length);
    const stem = base.slice(0, lastDot).slice(0, stemMax).replace(/[-.]+$/, '') || 'file';
    return `${stem}${ext}`;
  }

  return base.slice(0, MAX_BINARY_FILENAME_LENGTH);
}

export function deriveBinaryDisplayName(filename: string): string {
  const safe = sanitizeBinaryFilename(filename);
  const lastDot = safe.lastIndexOf('.');
  const stem = lastDot > 0 ? safe.slice(0, lastDot) : safe;
  const spaced = stem.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced || safe;
}

export function validateBinaryFileUpload(file: {
  name: string;
  size: number;
  type?: string;
}): BinaryFileValidationResult {
  if (!Number.isFinite(file.size) || file.size < 0) {
    return { valid: false, error: 'Invalid file size.' };
  }
  if (file.size > MAX_BINARY_FILE_BYTES) {
    return {
      valid: false,
      error: `"${file.name || 'File'}" is ${formatBinaryFileSize(file.size)}, which exceeds the ${MAX_BINARY_FILE_LABEL} limit.`,
    };
  }
  const sanitizedFilename = sanitizeBinaryFilename(file.name);
  const mimeType =
    typeof file.type === 'string' && file.type.trim().length > 0
      ? file.type.trim().slice(0, 128)
      : 'application/octet-stream';

  return { valid: true, sanitizedFilename, mimeType };
}

export function buildBinaryStoragePath(
  uid: string,
  fileId: string,
  safeFilename: string,
): string {
  const safeUid = (uid || 'user').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeId = (fileId || 'file').replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanName = sanitizeBinaryFilename(safeFilename);
  return `public_files/${safeUid}/${safeId}/${cleanName}`;
}

const SAFE_API_BINARY_DOWNLOAD_PATH = /^\/api\/binary-files\/[a-zA-Z0-9_-]{1,128}\/content$/;

export function isSafeDownloadUrl(url: string | null | undefined): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return true;
  if (SAFE_API_BINARY_DOWNLOAD_PATH.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function hasSafeDownloadUrl(url: string | null | undefined): url is string {
  const trimmed = (url || '').trim();
  return trimmed.length > 0 && isSafeDownloadUrl(trimmed);
}

function splitFilename(filename: string): { stem: string; ext: string } {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot > 0 && lastDot < filename.length - 1) {
    return { stem: filename.slice(0, lastDot), ext: filename.slice(lastDot) };
  }
  return { stem: filename, ext: '' };
}

/**
 * Assigns deterministic, collision-free archive paths under `files/` for a list
 * of binary file assets.
 */
export function resolveBinaryExportPaths(assets: BinaryFileAsset[]): Map<string, string> {
  const pathById = new Map<string, string>();
  const usedLower = new Set<string>();

  for (const asset of assets) {
    if (pathById.has(asset.id)) continue;
    const baseFilename = sanitizeBinaryFilename(asset.filename || asset.name || asset.id);
    const { stem, ext } = splitFilename(baseFilename);

    let candidate = `files/${baseFilename}`;
    let counter = 2;
    while (usedLower.has(candidate.toLowerCase())) {
      candidate = `files/${stem}-${counter}${ext}`;
      counter += 1;
    }

    usedLower.add(candidate.toLowerCase());
    pathById.set(asset.id, candidate);
  }

  return pathById;
}

/**
 * Collects every binary file referenced by either the workflow's global file list
 * or any station's `binaryFileIds`, in deterministic order without duplicates.
 */
export function collectReferencedBinaryFiles(state: PipelineState): BinaryFileAsset[] {
  const catalog = state.binaryFiles ?? [];
  if (catalog.length === 0) return [];
  const byId = new Map(catalog.map((asset) => [asset.id, asset]));

  const ordered: BinaryFileAsset[] = [];
  const seen = new Set<string>();

  const pushIfValid = (id: string) => {
    if (seen.has(id)) return;
    const asset = byId.get(id);
    if (!asset) return;
    seen.add(id);
    ordered.push(asset);
  };

  for (const id of state.workflow.globalBinaryFileIds ?? []) {
    pushIfValid(id);
  }
  for (const station of state.stations) {
    for (const id of station.binaryFileIds ?? []) {
      pushIfValid(id);
    }
  }

  return ordered;
}

// ============================================================================
// In-memory Blob Cache (avoids re-downloading newly uploaded files for export)
// ============================================================================

const blobCache = new Map<string, Blob>();

export function cacheBinaryFileBlob(fileId: string, blob: Blob): void {
  if (!fileId) return;
  blobCache.set(fileId, blob);
}

export function getCachedBinaryFileBlob(fileId: string): Blob | undefined {
  return blobCache.get(fileId);
}

export function evictCachedBinaryFileBlob(fileId: string): void {
  blobCache.delete(fileId);
}

export function clearBinaryFileBlobCache(): void {
  blobCache.clear();
}
