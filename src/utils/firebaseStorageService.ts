import {
  deleteObject,
  getBlob,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { storage } from '../firebase';
import type { BinaryFileAsset } from '../types/pipeline';
import {
  buildBinaryStoragePath,
  cacheBinaryFileBlob,
  evictCachedBinaryFileBlob,
  getCachedBinaryFileBlob,
  isSafeDownloadUrl,
  validateBinaryFileUpload,
} from './binaryFiles';

export interface UploadedStorageFile {
  storagePath: string;
  downloadUrl: string;
  sanitizedFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export function formatStorageErrorMessage(error: unknown, action: 'upload' | 'download' | 'delete'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    /bucket.+not found|404/i.test(rawMessage)
  ) {
    return `Firebase Storage bucket (${firebaseConfig.storageBucket}) is not enabled yet. Enable Storage in Firebase Console for project "${firebaseConfig.projectId}" and deploy storage.rules.`;
  }

  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return action === 'upload'
      ? `Upload blocked by Firebase Storage rules. Ensure Storage is enabled, storage.rules are deployed, and your Google account email is verified.`
      : `Download blocked by Firebase Storage rules. Ensure public read is enabled in storage.rules.`;
  }

  if (code === 'storage/retry-limit-exceeded' || /cors|network|failed to fetch/i.test(rawMessage)) {
    return action === 'download'
      ? `Could not fetch file from Firebase Storage (likely missing CORS configuration on bucket ${firebaseConfig.storageBucket}). Apply storage-cors.json to enable browser ZIP exports.`
      : `Could not reach Firebase Storage (${firebaseConfig.storageBucket}). Confirm Cloud Storage is enabled and CORS is configured.`;
  }

  return rawMessage || `Firebase Storage ${action} failed.`;
}

export async function uploadBinaryFileToStorage(params: {
  uid: string;
  fileId: string;
  file: File;
}): Promise<UploadedStorageFile> {
  const { uid, fileId, file } = params;
  const validation = validateBinaryFileUpload({
    name: file.name,
    size: file.size,
    type: file.type,
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const storagePath = buildBinaryStoragePath(uid, fileId, validation.sanitizedFilename);
  const storageRef = ref(storage, storagePath);

  try {
    await uploadBytes(storageRef, file, {
      contentType: validation.mimeType,
      customMetadata: {
        ownerId: uid,
        fileId,
        originalFilename: validation.sanitizedFilename,
      },
    });
    const downloadUrl = await getDownloadURL(storageRef);
    cacheBinaryFileBlob(fileId, file);
    return {
      storagePath,
      downloadUrl,
      sanitizedFilename: validation.sanitizedFilename,
      mimeType: validation.mimeType,
      sizeBytes: file.size,
    };
  } catch (error) {
    throw new Error(formatStorageErrorMessage(error, 'upload'));
  }
}

export async function downloadBinaryFileBlob(asset: Pick<
  BinaryFileAsset,
  'id' | 'filename' | 'storagePath' | 'downloadUrl'
>): Promise<Blob> {
  const cached = getCachedBinaryFileBlob(asset.id);
  if (cached) return cached;

  let lastError: unknown = null;

  if (asset.storagePath) {
    try {
      const storageRef = ref(storage, asset.storagePath);
      const blob = await getBlob(storageRef);
      cacheBinaryFileBlob(asset.id, blob);
      return blob;
    } catch (error) {
      lastError = error;
    }
  }

  if (asset.downloadUrl && isSafeDownloadUrl(asset.downloadUrl)) {
    try {
      const response = await fetch(asset.downloadUrl, { mode: 'cors' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} downloading ${asset.filename}`);
      }
      const blob = await response.blob();
      cacheBinaryFileBlob(asset.id, blob);
      return blob;
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(formatStorageErrorMessage(lastError, 'download'));
}

export async function deleteBinaryFileFromStorage(
  fileId: string,
  storagePath: string,
): Promise<void> {
  evictCachedBinaryFileBlob(fileId);
  if (!storagePath) return;

  try {
    await deleteObject(ref(storage, storagePath));
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    // Ignore missing object so stale metadata can still be cleaned up
    if (code === 'storage/object-not-found') {
      return;
    }
    throw new Error(formatStorageErrorMessage(error, 'delete'));
  }
}
