import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBinaryFileContentUrl,
  buildCloudSqlStoragePath,
  buildContentDispositionHeader,
  formatBinaryFileApiRecord,
  generateServerBinaryFileId,
  isValidBinaryFileId,
  parseBinaryFileTags,
  resolveBinaryFileReplacementFields,
  sanitizeMimeType,
} from './binaryFileApiHelpers.ts';

test('isValidBinaryFileId accepts valid IDs and rejects traversal or invalid characters', () => {
  assert.equal(isValidBinaryFileId('file-abc123_XYZ'), true);
  assert.equal(isValidBinaryFileId(generateServerBinaryFileId()), true);
  assert.equal(isValidBinaryFileId(''), false);
  assert.equal(isValidBinaryFileId('../secret'), false);
  assert.equal(isValidBinaryFileId('file/with/slash'), false);
  assert.equal(isValidBinaryFileId('a'.repeat(129)), false);
  assert.equal(isValidBinaryFileId(null), false);
});

test('sanitizeMimeType allows valid MIME types and blocks header injection', () => {
  assert.equal(sanitizeMimeType('application/pdf'), 'application/pdf');
  assert.equal(sanitizeMimeType('image/png; charset=binary'), 'image/png');
  assert.equal(
    sanitizeMimeType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  assert.equal(sanitizeMimeType('text/plain\r\nSet-Cookie: evil=1'), 'text/plain');
  assert.equal(sanitizeMimeType('not-a-mime'), 'application/octet-stream');
  assert.equal(sanitizeMimeType(''), 'application/octet-stream');
});

test('parseBinaryFileTags normalizes JSON arrays, string arrays, and comma-separated input', () => {
  assert.deepEqual(parseBinaryFileTags('["#Architecture", "Spec", "architecture"]'), [
    'architecture',
    'spec',
  ]);
  assert.deepEqual(parseBinaryFileTags('qa, #Backend , QA'), ['qa', 'backend']);
  assert.deepEqual(parseBinaryFileTags(['Design', '  ', '#design']), ['design']);
  assert.deepEqual(parseBinaryFileTags(null), []);
});

test('formatBinaryFileApiRecord maps Cloud SQL rows into safe API DTOs', () => {
  const updatedAt = new Date('2026-12-07T10:00:00.000Z');
  const dto = formatBinaryFileApiRecord({
    id: 'file-123',
    ownerId: 'uid-alice',
    name: 'Architecture Diagram',
    filename: '../Architecture Diagram (v2).png',
    description: 'Reference system architecture',
    mimeType: 'image/png',
    sizeBytes: 4096,
    tags: ['architecture'],
    createdAt: updatedAt,
    updatedAt,
  });

  assert.equal(dto.id, 'file-123');
  assert.equal(dto.ownerId, 'uid-alice');
  assert.equal(dto.filename, 'Architecture-Diagram-v2.png');
  assert.equal(dto.storagePath, buildCloudSqlStoragePath('file-123'));
  assert.equal(dto.downloadUrl, buildBinaryFileContentUrl('file-123'));
  assert.equal(dto.downloadUrl, '/api/binary-files/file-123/content');
  assert.equal(dto.updatedAt, '2026-12-07T10:00:00.000Z');
});

test('buildContentDispositionHeader enforces attachment disposition with sanitized filename', () => {
  const header = buildContentDispositionHeader('../../evil"name\r\n.pdf');
  assert.ok(header.startsWith('attachment; filename="'));
  assert.ok(!header.includes('\r'));
  assert.ok(!header.includes('\n'));
  assert.ok(!header.includes('..'));
});

test('resolveBinaryFileReplacementFields preserves omitted metadata and sanitizes uploaded file fields', () => {
  const existing = {
    name: 'Architecture Diagram',
    filename: 'arch-v1.png',
    description: 'System diagram',
    tags: ['architecture', 'v1'],
  };

  const preserved = resolveBinaryFileReplacementFields({
    existing,
    body: {},
    uploadedFilename: '../arch-v2 final.pdf',
    uploadedMimeType: 'application/pdf; charset=binary',
  });
  assert.equal(preserved.ok, true);
  if (preserved.ok) {
    assert.equal(preserved.name, 'Architecture Diagram');
    assert.equal(preserved.description, 'System diagram');
    assert.deepEqual(preserved.tags, ['architecture', 'v1']);
    assert.equal(preserved.filename, 'arch-v2-final.pdf');
    assert.equal(preserved.mimeType, 'application/pdf');
  }

  const overridden = resolveBinaryFileReplacementFields({
    existing,
    body: {
      name: '  Updated Diagram  ',
      description: 'New revision',
      tags: '["architecture", "v2"]',
      mimeType: 'image/webp\r\nX-Injected: 1',
    },
    uploadedFilename: 'diagram.webp',
    uploadedMimeType: 'application/octet-stream',
  });
  assert.equal(overridden.ok, true);
  if (overridden.ok) {
    assert.equal(overridden.name, 'Updated Diagram');
    assert.equal(overridden.description, 'New revision');
    assert.deepEqual(overridden.tags, ['architecture', 'v2']);
    assert.equal(overridden.filename, 'diagram.webp');
    assert.equal(overridden.mimeType, 'image/webp');
  }

  const emptyName = resolveBinaryFileReplacementFields({
    existing,
    body: { name: '   ' },
    uploadedFilename: 'diagram.webp',
    uploadedMimeType: 'image/webp',
  });
  assert.equal(emptyName.ok, false);
});
