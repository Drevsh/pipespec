import type { BinaryFileAsset, PipelineState } from '../types/pipeline';

export type BinaryFileDropTarget = { kind: 'workflow' } | { kind: 'station'; stationId: string };

export function hasNativeFileDrag(data: {
  types: readonly string[];
  items: ArrayLike<{ kind: string }>;
  files: { length: number };
}): boolean {
  return Array.from(data.types).includes('Files') ||
    Array.from(data.items).some((item) => item.kind === 'file') ||
    data.files.length > 0;
}

export async function uploadDroppedBinaryFiles(
  files: File[],
  upload: (file: File, onFailure: (message: string) => void) => Promise<BinaryFileAsset | null>,
): Promise<{ uploaded: BinaryFileAsset[]; failed: string[] }> {
  const uploaded: BinaryFileAsset[] = [];
  const failed: string[] = [];
  for (const file of files) {
    let failure = '';
    const asset = await upload(file, (message) => { failure = message; });
    if (asset) uploaded.push(asset);
    else failed.push(`${file.name}: ${failure || 'Upload failed; check the cloud sync error.'}`);
  }
  return { uploaded, failed };
}

export function attachDroppedBinaryFiles(
  state: PipelineState,
  files: BinaryFileAsset[],
  target: BinaryFileDropTarget | null,
): PipelineState {
  const ids = files.map((file) => file.id);
  const merged = [...files, ...(state.binaryFiles || []).filter((file) => !ids.includes(file.id))];
  if (!target) return { ...state, binaryFiles: merged };
  if (target.kind === 'workflow') {
    const assigned = state.workflow.globalBinaryFileIds || [];
    return {
      ...state,
      binaryFiles: merged,
      workflow: { ...state.workflow, globalBinaryFileIds: [...assigned, ...ids.filter((id) => !assigned.includes(id))] },
    };
  }
  return {
    ...state,
    binaryFiles: merged,
    stations: state.stations.map((station) => {
      if (station.id !== target.stationId) return station;
      const assigned = station.binaryFileIds || [];
      return { ...station, binaryFileIds: [...assigned, ...ids.filter((id) => !assigned.includes(id))] };
    }),
  };
}

export function readLibraryFileDrag(data: Pick<DataTransfer, 'getData'>): string | null {
  const raw = data.getData('application/x-pipespec-file');
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'id' in parsed && typeof parsed.id === 'string' && parsed.id) return parsed.id;
    } catch {
      // Fall back to the plain-text drag payload.
    }
  }
  const plain = data.getData('text/plain');
  return plain.startsWith('pipespec:file:') ? plain.slice('pipespec:file:'.length) || null : null;
}
