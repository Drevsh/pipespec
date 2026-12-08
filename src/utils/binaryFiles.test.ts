import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBinaryStoragePath,
  collectReferencedBinaryFiles,
  deriveBinaryDisplayName,
  formatBinaryFileSize,
  isSafeDownloadUrl,
  MAX_BINARY_FILE_BYTES,
  resolveBinaryExportPaths,
  sanitizeBinaryFilename,
  validateBinaryFileUpload,
} from './binaryFiles';
import { createInitialPipelineState } from '../data/starterLibrary';
import type { BinaryFileAsset } from '../types/pipeline';
import { attachDroppedBinaryFiles, hasNativeFileDrag, readLibraryFileDrag, uploadDroppedBinaryFiles } from './droppedBinaryFiles';

function makeAsset(overrides: Partial<BinaryFileAsset> & { id: string }): BinaryFileAsset {
  return {
    name: 'Spec Diagram',
    filename: 'spec-diagram.png',
    description: 'Architecture reference diagram',
    mimeType: 'image/png',
    sizeBytes: 2048,
    storagePath: `public_files/uid1/${overrides.id}/spec-diagram.png`,
    downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/file',
    tags: ['architecture'],
    ...overrides,
  };
}

test('dropped files attach only to the intended workflow or station', () => {
  const state = createInitialPipelineState();
  const files = [makeAsset({ id: 'one' }), makeAsset({ id: 'two' })];
  const stationId = state.stations[0].id;
  const stationResult = attachDroppedBinaryFiles(state, files, { kind: 'station', stationId });
  assert.deepEqual(stationResult.stations[0].binaryFileIds, ['one', 'two']);
  assert.deepEqual(stationResult.workflow.globalBinaryFileIds || [], []);
  assert.deepEqual(state.stations[0].binaryFileIds || [], []);
  const workflowResult = attachDroppedBinaryFiles(stationResult, [files[0]], { kind: 'workflow' });
  assert.deepEqual(workflowResult.workflow.globalBinaryFileIds, ['one']);
  assert.deepEqual(workflowResult.stations[0].binaryFileIds, ['one', 'two']);
  assert.equal(workflowResult.binaryFiles?.length, 2);
  const libraryOnly = attachDroppedBinaryFiles(state, files, null);
  assert.deepEqual(libraryOnly.workflow.globalBinaryFileIds || [], []);
  assert.deepEqual(libraryOnly.stations[0].binaryFileIds || [], []);
});

test('library file drag reads its custom payload or plain-text fallback', () => {
  const data = (custom: string, plain: string) => ({
    getData: (type: string) => type === 'application/x-pipespec-file' ? custom : plain,
  });
  assert.equal(readLibraryFileDrag(data('{"id":"file-1"}', '')), 'file-1');
  assert.equal(readLibraryFileDrag(data('invalid', 'pipespec:file:file-2')), 'file-2');
  assert.equal(readLibraryFileDrag(data('', 'pipespec:agent:agent-1')), null);
});

test('native file drags are detected even when files are protected until drop', () => {
  const data = (types: string[], kinds: string[], fileCount = 0) => ({
    types,
    items: kinds.map((kind) => ({ kind })),
    files: { length: fileCount },
  });
  assert.equal(hasNativeFileDrag(data(['Files'], [])), true);
  assert.equal(hasNativeFileDrag(data([], ['file'])), true);
  assert.equal(hasNativeFileDrag(data([], [], 1)), true);
  assert.equal(hasNativeFileDrag(data(['text/plain'], ['string'])), false);
});

test('batch drops retain successful uploads and report individual failures', async () => {
  const files = [{ name: 'good.bin' }, { name: 'bad.bin' }] as File[];
  const result = await uploadDroppedBinaryFiles(files, async (file, fail) => {
    if (file.name === 'bad.bin') {
      fail('Storage unavailable');
      return null;
    }
    return makeAsset({ id: 'good' });
  });
  assert.deepEqual(result.uploaded.map((file) => file.id), ['good']);
  assert.deepEqual(result.failed, ['bad.bin: Storage unavailable']);
  const assigned = attachDroppedBinaryFiles(createInitialPipelineState(), result.uploaded, { kind: 'workflow' });
  assert.deepEqual(assigned.workflow.globalBinaryFileIds, ['good']);
});

test('validateBinaryFileUpload accepts files up to exact 10 MB boundary and rejects larger files', () => {
  const exactMax = validateBinaryFileUpload({
    name: 'dataset.parquet',
    size: MAX_BINARY_FILE_BYTES,
    type: 'application/octet-stream',
  });
  assert.equal(exactMax.valid, true);
  if (exactMax.valid) {
    assert.equal(exactMax.sanitizedFilename, 'dataset.parquet');
    assert.equal(exactMax.mimeType, 'application/octet-stream');
  }

  const zeroByte = validateBinaryFileUpload({ name: 'empty.bin', size: 0, type: '' });
  assert.equal(zeroByte.valid, true);
  if (zeroByte.valid) {
    assert.equal(zeroByte.mimeType, 'application/octet-stream');
  }

  const overMax = validateBinaryFileUpload({
    name: 'huge-model.bin',
    size: MAX_BINARY_FILE_BYTES + 1,
    type: 'application/octet-stream',
  });
  assert.equal(overMax.valid, false);
  if (!overMax.valid) {
    assert.match(overMax.error, /10 MB/);
  }
});

test('sanitizeBinaryFilename prevents path traversal and preserves file extension', () => {
  assert.equal(sanitizeBinaryFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeBinaryFilename('C:\\Users\\demo\\My Spec (v2).pdf'), 'My-Spec-v2.pdf');
  assert.equal(sanitizeBinaryFilename('.hidden-env'), 'hidden-env');
  assert.equal(sanitizeBinaryFilename('   '), 'attachment.bin');

  const longName = `${'a'.repeat(220)}.xlsx`;
  const sanitized = sanitizeBinaryFilename(longName);
  assert.ok(sanitized.length <= 160);
  assert.ok(sanitized.endsWith('.xlsx'));
});

test('deriveBinaryDisplayName and formatBinaryFileSize produce readable labels', () => {
  assert.equal(deriveBinaryDisplayName('api_schema-v2.json'), 'api schema v2');
  assert.equal(formatBinaryFileSize(512), '512 B');
  assert.equal(formatBinaryFileSize(2048), '2.0 KB');
  assert.equal(formatBinaryFileSize(MAX_BINARY_FILE_BYTES), '10.00 MB');
});

test('buildBinaryStoragePath scopes uploads to user and file ID', () => {
  assert.equal(
    buildBinaryStoragePath('uid-123', 'file-abc', '../report final.pdf'),
    'public_files/uid-123/file-abc/report-final.pdf',
  );
});

test('isSafeDownloadUrl accepts https and same-origin binary API URLs and rejects unsafe schemes or paths', () => {
  assert.equal(isSafeDownloadUrl(''), true);
  assert.equal(isSafeDownloadUrl('/api/binary-files/file-abc_123/content'), true);
  assert.equal(
    isSafeDownloadUrl('https://firebasestorage.googleapis.com/v0/b/bucket/o/file?alt=media'),
    true,
  );
  assert.equal(isSafeDownloadUrl('/api/binary-files/../secret/content'), false);
  assert.equal(isSafeDownloadUrl('//evil.example.com/file.bin'), false);
  assert.equal(isSafeDownloadUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDownloadUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeDownloadUrl('http://example.com/file.bin'), false);
});

test('resolveBinaryExportPaths deduplicates colliding filenames deterministically', () => {
  const a = makeAsset({ id: 'file-1', filename: 'schema.pdf' });
  const b = makeAsset({ id: 'file-2', filename: 'schema.pdf' });
  const c = makeAsset({ id: 'file-3', filename: 'SCHEMA.PDF' });

  const map = resolveBinaryExportPaths([a, b, c]);
  assert.equal(map.get('file-1'), 'files/schema.pdf');
  assert.equal(map.get('file-2'), 'files/schema-2.pdf');
  assert.equal(map.get('file-3'), 'files/SCHEMA-3.PDF');
});

test('collectReferencedBinaryFiles returns deduplicated global and station binary files only', () => {
  const state = createInitialPipelineState();
  const f1 = makeAsset({ id: 'file-global', filename: 'brand-guide.pdf' });
  const f2 = makeAsset({ id: 'file-station', filename: 'wireframe.png' });
  const f3 = makeAsset({ id: 'file-unused', filename: 'unused.zip' });

  state.binaryFiles = [f1, f2, f3];
  state.workflow.globalBinaryFileIds = ['file-global', 'missing-id'];
  state.stations[0].binaryFileIds = ['file-global', 'file-station'];

  const referenced = collectReferencedBinaryFiles(state);
  assert.deepEqual(
    referenced.map((f) => f.id),
    ['file-global', 'file-station'],
  );
});
