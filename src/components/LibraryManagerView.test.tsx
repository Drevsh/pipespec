import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MarkdownDefinition } from '../types/pipeline';
import { LibraryManagerView } from './LibraryManagerView';

test('library shows mandatory and optional policy status in desktop and mobile views', () => {
  const definition: MarkdownDefinition = {
    id: 'required',
    kind: 'workflow',
    name: 'Required policy',
    filename: 'required.md',
    description: '',
    content: '# Required',
    tags: [],
    mandatory: true,
  };
  const html = renderToStaticMarkup(createElement(LibraryManagerView, {
    definitions: [
      definition,
      { ...definition, id: 'optional', name: 'Optional policy', mandatory: false },
      { ...definition, id: 'legacy', name: 'Legacy policy', mandatory: undefined },
      { ...definition, id: 'station', kind: 'station', name: 'Station', mandatory: undefined },
    ],
    activeWorkflowHarness: 'opencode',
    onUploadFiles: () => {},
    onCreateNew: () => {},
    onEditDefinition: () => {},
    onDeleteDefinition: () => {},
  }));
  assert.equal((html.match(/>Mandatory<\/span>/g) || []).length, 2);
  assert.equal((html.match(/>Optional<\/span>/g) || []).length, 4);
});
