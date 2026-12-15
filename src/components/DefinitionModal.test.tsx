import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BinaryFileAsset, MarkdownDefinition } from '../types/pipeline';
import { uploadSkillAttachmentsBatch } from '../utils/skillAttachments';
import { DefinitionModal } from './DefinitionModal';

const sampleSkill: MarkdownDefinition = {
  id: 'skill-audit',
  kind: 'skill',
  name: 'Security Audit',
  filename: 'security-audit.md',
  description: 'Audit checklist',
  content: '---\nname: security-audit\ndescription: Audit checklist\n---\n\n# Security Audit\n',
  tags: ['security'],
  attachedFiles: [],
};

function makeAsset(id: string, filename: string, sizeBytes = 128): BinaryFileAsset {
  return {
    id,
    name: filename,
    filename,
    mimeType: 'application/octet-stream',
    sizeBytes,
    storagePath: `binary-files/${id}/${filename}`,
    downloadUrl: `/api/binary-files/${id}/content`,
    description: '',
    tags: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('uploadSkillAttachmentsBatch uploads dropped files, preserves webkitRelativePath, and deduplicates', async () => {
  const file1 = new File(['print("ok")'], 'check.py', { type: 'text/x-python' });
  Object.defineProperty(file1, 'webkitRelativePath', { value: 'scripts/check.py' });
  const file2 = new File(['{"strict":true}'], 'rules.json', { type: 'application/json' });

  let seq = 0;
  const result = await uploadSkillAttachmentsBatch({
    files: [file1, file2],
    existingAttachments: [{ binaryFileId: 'existing-1', relativePath: 'readme.txt' }],
    uploadFile: async (file) => {
      seq += 1;
      return makeAsset(`bin-${seq}`, file.name, file.size);
    },
  });

  assert.equal(result.error, null);
  assert.equal(result.added.length, 2);
  assert.deepEqual(result.added, [
    { binaryFileId: 'bin-1', relativePath: 'scripts/check.py' },
    { binaryFileId: 'bin-2', relativePath: 'rules.json' },
  ]);
  assert.equal(result.nextAttachments.length, 3);
});

test('uploadSkillAttachmentsBatch rejects oversized files and max-file limit before uploading', async () => {
  let called = 0;
  const oversizedFile = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.bin', {
    type: 'application/octet-stream',
  });

  const oversizedResult = await uploadSkillAttachmentsBatch({
    files: [oversizedFile],
    existingAttachments: [],
    uploadFile: async () => {
      called += 1;
      return makeAsset('bin-1', 'huge.bin');
    },
  });
  assert.equal(called, 0);
  assert.match(oversizedResult.error || '', /10\s*MB|exceeds|large/i);

  const validFile = new File(['abc'], 'a.txt', { type: 'text/plain' });
  const limitResult = await uploadSkillAttachmentsBatch({
    files: [validFile],
    existingAttachments: [{ binaryFileId: 'b1' }, { binaryFileId: 'b2' }],
    maxFiles: 2,
    uploadFile: async () => {
      called += 1;
      return makeAsset('bin-3', 'a.txt');
    },
  });
  assert.equal(called, 0);
  assert.match(limitResult.error || '', /at most 2 attached files/i);
});

test('uploadSkillAttachmentsBatch keeps already-uploaded files when a later file fails', async () => {
  const f1 = new File(['ok'], 'first.txt', { type: 'text/plain' });
  const f2 = new File(['fail'], 'second.txt', { type: 'text/plain' });

  const result = await uploadSkillAttachmentsBatch({
    files: [f1, f2],
    existingAttachments: [],
    uploadFile: async (file) => (file.name === 'first.txt' ? makeAsset('bin-1', 'first.txt') : null),
  });

  assert.equal(result.added.length, 1);
  assert.equal(result.added[0].binaryFileId, 'bin-1');
  assert.match(result.error || '', /Could not upload "second\.txt"/);
});

test('DefinitionModal renders skill attached files drag-and-drop dropzone in edit mode only', () => {
  const editHtml = renderToStaticMarkup(
    createElement(DefinitionModal, {
      initialDefinition: sampleSkill,
      defaultKind: 'skill',
      binaryFiles: [makeAsset('b1', 'schema.json')],
      onUploadBinaryFileForSkill: async () => null,
      onSave: () => {},
      onClose: () => {},
    }),
  );
  assert.match(editHtml, /data-testid="skill-attached-files-editor"/);
  assert.match(editHtml, /data-testid="skill-attached-files-dropzone"/);
  assert.match(editHtml, /Drop files here or click to attach/);

  const readOnlyHtml = renderToStaticMarkup(
    createElement(DefinitionModal, {
      initialDefinition: sampleSkill,
      defaultKind: 'skill',
      readOnly: true,
      onUploadBinaryFileForSkill: async () => null,
      onSave: () => {},
      onClose: () => {},
    }),
  );
  assert.doesNotMatch(readOnlyHtml, /data-testid="skill-attached-files-dropzone"/);

  const previewHtml = renderToStaticMarkup(
    createElement(DefinitionModal, {
      initialDefinition: sampleSkill,
      defaultKind: 'skill',
      previewOnly: true,
      onUploadBinaryFileForSkill: async () => null,
      onSave: () => {},
      onClose: () => {},
    }),
  );
  assert.doesNotMatch(previewHtml, /data-testid="skill-attached-files-dropzone"/);
});
