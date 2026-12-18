import type { BinaryFileAsset } from '../types/pipeline';
import {
  cacheBinaryFileBlob,
  evictCachedBinaryFileBlob,
  getCachedBinaryFileBlob,
  isSafeDownloadUrl,
  validateBinaryFileUpload,
} from './binaryFiles';

interface ApiBinaryFileRecord extends BinaryFileAsset {
  ownerId?: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // Non-JSON response body
  }
  return `${fallback} (HTTP ${response.status})`;
}

function toClientAsset(record: ApiBinaryFileRecord): BinaryFileAsset {
  return {
    id: record.id,
    name: record.name,
    filename: record.filename,
    description: record.description || '',
    mimeType: record.mimeType || 'application/octet-stream',
    sizeBytes: record.sizeBytes,
    storagePath: record.storagePath || `cloudsql://binary_files/${record.id}`,
    downloadUrl:
      record.downloadUrl && isSafeDownloadUrl(record.downloadUrl)
        ? record.downloadUrl
        : `/api/binary-files/${encodeURIComponent(record.id)}/content`,
    tags: Array.isArray(record.tags) ? record.tags : [],
    updatedAt: record.updatedAt || new Date().toISOString(),
  };
}

export async function listBinaryFilesFromApi(): Promise<{
  binaryFiles: BinaryFileAsset[];
  ownerByBinaryFileId: Record<string, string>;
}> {
  const response = await fetch('/api/binary-files', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to load uploaded files'));
  }

  const data = (await response.json()) as { files?: ApiBinaryFileRecord[] };
  const records = Array.isArray(data.files) ? data.files : [];
  const binaryFiles: BinaryFileAsset[] = [];
  const ownerByBinaryFileId: Record<string, string> = {};

  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    binaryFiles.push(toClientAsset(record));
    if (typeof record.ownerId === 'string' && record.ownerId) {
      ownerByBinaryFileId[record.id] = record.ownerId;
    }
  }

  return { binaryFiles, ownerByBinaryFileId };
}

export async function uploadBinaryFileToApi(params: {
  file: File;
  name: string;
  description: string;
  tags: string[];
  idToken: string;
}): Promise<{ asset: BinaryFileAsset; ownerId: string }> {
  const { file, name, description, tags, idToken } = params;
  const validation = validateBinaryFileUpload({
    name: file.name,
    size: file.size,
    type: file.type,
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const formData = new FormData();
  formData.append('file', file, validation.sanitizedFilename);
  formData.append('name', name.trim() || validation.sanitizedFilename);
  formData.append('description', description.trim());
  formData.append('mimeType', validation.mimeType);
  formData.append('tags', JSON.stringify(tags));

  const response = await fetch('/api/binary-files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
    credentials: 'same-origin',
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to upload binary file'));
  }

  const data = (await response.json()) as { file?: ApiBinaryFileRecord };
  if (!data.file || typeof data.file.id !== 'string') {
    throw new Error('Server returned an unexpected upload response.');
  }

  const asset = toClientAsset(data.file);
  cacheBinaryFileBlob(asset.id, file);
  return {
    asset,
    ownerId: typeof data.file.ownerId === 'string' ? data.file.ownerId : '',
  };
}

export async function updateBinaryFileMetadataInApi(params: {
  asset: BinaryFileAsset;
  idToken: string;
}): Promise<BinaryFileAsset> {
  const { asset, idToken } = params;
  const response = await fetch(`/api/binary-files/${encodeURIComponent(asset.id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      name: asset.name,
      description: asset.description,
      tags: asset.tags,
    }),
    credentials: 'same-origin',
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to update file details'));
  }

  const data = (await response.json()) as { file?: ApiBinaryFileRecord };
  if (!data.file || typeof data.file.id !== 'string') {
    throw new Error('Server returned an unexpected update response.');
  }
  return toClientAsset(data.file);
}

export async function replaceBinaryFileInApi(params: {
  asset: BinaryFileAsset;
  file: File;
  idToken: string;
}): Promise<BinaryFileAsset> {
  const { asset, file, idToken } = params;
  const validation = validateBinaryFileUpload({
    name: file.name,
    size: file.size,
    type: file.type,
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const formData = new FormData();
  formData.append('file', file, validation.sanitizedFilename);
  formData.append('name', asset.name.trim() || validation.sanitizedFilename);
  formData.append('description', asset.description.trim());
  formData.append('mimeType', validation.mimeType);
  formData.append('tags', JSON.stringify(asset.tags));

  const response = await fetch(`/api/binary-files/${encodeURIComponent(asset.id)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
    credentials: 'same-origin',
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to replace binary file'));
  }

  const data = (await response.json()) as { file?: ApiBinaryFileRecord };
  if (!data.file || typeof data.file.id !== 'string') {
    throw new Error('Server returned an unexpected replacement response.');
  }

  const updated = toClientAsset(data.file);
  cacheBinaryFileBlob(updated.id, file);
  return updated;
}

export async function deleteBinaryFileFromApi(params: {
  fileId: string;
  idToken: string;
}): Promise<void> {
  const { fileId, idToken } = params;
  evictCachedBinaryFileBlob(fileId);

  const response = await fetch(`/api/binary-files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    credentials: 'same-origin',
  });

  if (response.status === 404) {
    return;
  }

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to delete binary file'));
  }
}

export async function downloadBinaryFileBlob(
  asset: Pick<BinaryFileAsset, 'id' | 'filename' | 'storagePath' | 'downloadUrl'>,
): Promise<Blob> {
  const cached = getCachedBinaryFileBlob(asset.id);
  if (cached) return cached;

  const candidateUrl =
    asset.downloadUrl && isSafeDownloadUrl(asset.downloadUrl)
      ? asset.downloadUrl
      : VALID_ID_REGEX.test(asset.id)
        ? `/api/binary-files/${encodeURIComponent(asset.id)}/content`
        : '';

  if (!candidateUrl) {
    throw new Error(`No valid download path available for "${asset.filename}".`);
  }

  const isSameOriginApi = candidateUrl.startsWith('/api/');
  const response = await fetch(
    candidateUrl,
    isSameOriginApi ? { credentials: 'same-origin' } : { mode: 'cors' },
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, `Failed to download "${asset.filename}"`),
    );
  }

  const blob = await response.blob();
  cacheBinaryFileBlob(asset.id, blob);
  return blob;
}
