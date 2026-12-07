import JSZip from 'jszip';
import type { ExportFileEntry, ExportHarnessPreset } from '../types/pipeline';
import { formatBinaryFileSize } from './binaryFiles';
import { downloadBinaryFileBlob } from './firebaseStorageService';
import { getHarnessPresetMeta } from './harnessPresets';
import { slugify } from './markdownParser';

async function addEntriesToZip(zip: JSZip, entries: ExportFileEntry[]): Promise<void> {
  const binaryEntries: ExportFileEntry[] = [];

  for (const entry of entries) {
    if (entry.isBinary) {
      binaryEntries.push(entry);
    } else {
      zip.file(entry.path, entry.content);
    }
  }

  if (binaryEntries.length > 0) {
    const resolved = await Promise.all(
      binaryEntries.map(async (entry) => {
        const blob = await downloadBinaryFileBlob({
          id: entry.binaryFileId || entry.path,
          filename: entry.path,
          storagePath: entry.storagePath || '',
          downloadUrl: entry.downloadUrl || '',
        });
        return { path: entry.path, blob };
      }),
    );

    for (const item of resolved) {
      zip.file(item.path, item.blob, { binary: true });
    }
  }
}

export async function downloadPipelineZip(
  workflowTitle: string,
  entries: ExportFileEntry[],
  harness: ExportHarnessPreset = 'generic',
): Promise<string> {
  const zip = new JSZip();
  await addEntriesToZip(zip, entries);

  const blob = await zip.generateAsync({ type: 'blob' });
  const suffix = getHarnessPresetMeta(harness).zipSuffix;
  const filename = `${slugify(workflowTitle || 'ai-pipeline')}-${suffix}.zip`;
  triggerBrowserDownload(blob, filename);
  return filename;
}

export async function downloadMultiWorkflowZip(
  workflowCount: number,
  entries: ExportFileEntry[],
  harness: ExportHarnessPreset = 'generic',
  singleWorkflowId?: string,
  customStem?: string,
): Promise<string> {
  const zip = new JSZip();
  await addEntriesToZip(zip, entries);

  const blob = await zip.generateAsync({ type: 'blob' });
  const suffix = getHarnessPresetMeta(harness).zipSuffix;
  const stem = customStem?.trim()
    ? slugify(customStem)
    : workflowCount === 1 && singleWorkflowId
      ? slugify(singleWorkflowId)
      : `pipespec-${workflowCount}-workflows`;
  const filename = `${stem}-${suffix}.zip`;
  triggerBrowserDownload(blob, filename);
  return filename;
}

export function downloadSingleMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  triggerBrowserDownload(blob, filename);
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes: number): string {
  return formatBinaryFileSize(bytes);
}
