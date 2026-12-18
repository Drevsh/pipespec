import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BinaryFileModal } from './BinaryFileModal';
import type { BinaryFileAsset } from '../types/pipeline';

const SAMPLE_FILE: BinaryFileAsset = {
  id: 'file-arch-1',
  name: 'Architecture Diagram',
  filename: 'architecture-v1.pdf',
  description: 'Core platform architecture',
  mimeType: 'application/pdf',
  sizeBytes: 24576,
  storagePath: 'cloudsql://binary_files/file-arch-1',
  downloadUrl: '/api/binary-files/file-arch-1/content',
  tags: ['architecture'],
  updatedAt: '2026-12-10T10:00:00.000Z',
};

const noopAsync = async () => true;
const noop = () => {};

test('Edit Attached File renders replacement dropzone when editable', () => {
  const html = renderToStaticMarkup(
    createElement(BinaryFileModal, {
      initialFile: SAMPLE_FILE,
      canContribute: true,
      readOnly: false,
      onUpload: noopAsync,
      onUpdate: noopAsync,
      onClose: noop,
    }),
  );

  assert.ok(html.includes('Edit Attached File'));
  assert.ok(html.includes('files/architecture-v1.pdf'));
  assert.ok(html.includes('data-testid="binary-file-dropzone"'));
  assert.ok(html.includes('data-testid="binary-file-input"'));
  assert.ok(html.includes('Drop a new file here or click to replace'));
  assert.ok(html.includes('Save Changes'));
});

test('Edit Attached File renders staged replacement preview and Save & Replace File action', () => {
  const replacement = new File(['v2-bytes'], 'architecture-v2.pdf', {
    type: 'application/pdf',
  });
  const html = renderToStaticMarkup(
    createElement(BinaryFileModal, {
      initialFile: SAMPLE_FILE,
      initialSelectedFile: replacement,
      canContribute: true,
      readOnly: false,
      onUpload: noopAsync,
      onUpdate: noopAsync,
      onClose: noop,
    }),
  );

  assert.ok(html.includes('data-testid="binary-file-replacement-preview"'));
  assert.ok(html.includes('architecture-v2.pdf'));
  assert.ok(html.includes('Will replace'));
  assert.ok(html.includes('Keep current'));
  assert.ok(html.includes('Save &amp; Replace File'));
});

test('Inspect Attached File hides replacement dropzone when readOnly', () => {
  const html = renderToStaticMarkup(
    createElement(BinaryFileModal, {
      initialFile: SAMPLE_FILE,
      canContribute: false,
      readOnly: true,
      readOnlyReason: 'Read-only — sign in to edit your own uploaded files.',
      onUpload: noopAsync,
      onUpdate: noopAsync,
      onClose: noop,
    }),
  );

  assert.ok(html.includes('Inspect Attached File'));
  assert.ok(html.includes('files/architecture-v1.pdf'));
  assert.ok(!html.includes('data-testid="binary-file-dropzone"'));
  assert.ok(!html.includes('data-testid="binary-file-input"'));
  assert.ok(!html.includes('Drop a new file here or click to replace'));
});
