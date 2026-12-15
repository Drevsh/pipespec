import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BinaryFileAsset, MarkdownDefinition, McpServerConfig } from '../types/pipeline';
import { BinaryFilesSection } from '../features/library/BinaryFilesSection';
import { McpServersSection } from '../features/library/McpServersSection';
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

test('library Files and MCP sections omit active workflow assignment columns and buttons', () => {
  const file: BinaryFileAsset = {
    id: 'file-1',
    name: 'Architecture Diagram',
    filename: 'arch.png',
    mimeType: 'image/png',
    sizeBytes: 2048,
    storagePath: 'binary-files/file-1/arch.png',
    downloadUrl: '/api/binary-files/file-1/content',
    description: 'System diagram',
    tags: ['docs'],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const filesHtml = renderToStaticMarkup(createElement(BinaryFilesSection, {
    files: [file],
    selectedTag: null,
    onToggleTag: () => {},
    onEditBinaryFile: () => {},
    onDeleteBinaryFile: () => {},
  }));
  assert.match(filesHtml, /Architecture Diagram/);
  assert.doesNotMatch(filesHtml, /Active Workflow|\+ Attach|Attached ✓|\+ Workflow|Workflow ✓/);

  const server: McpServerConfig = {
    id: 'mcp-1',
    key: 'github',
    name: 'GitHub MCP',
    description: 'Repo tools',
    tags: ['git'],
    opencodeJson: JSON.stringify({ type: 'local', command: ['npx', '-y', '@modelcontextprotocol/server-github'] }),
    githubJson: JSON.stringify({ command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] }),
  };
  const mcpHtml = renderToStaticMarkup(createElement(McpServersSection, {
    servers: [server],
    selectedTag: null,
    onToggleTag: () => {},
    onEditMcpServer: () => {},
    onDeleteMcpServer: () => {},
  }));
  assert.match(mcpHtml, /GitHub MCP/);
  assert.doesNotMatch(mcpHtml, />Workflow<\/th>|\+ Assign|Assigned ✓|\+ Assign to Workflow|Assigned to Workflow/);
});
