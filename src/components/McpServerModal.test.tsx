import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { McpServerModal } from './McpServerModal';

test('MCP editor does not offer assignment and warns only for an assigned incompatible server', () => {
  const server = {
    id: 'mcp-1',
    name: 'GitHub server',
    key: 'github-server',
    description: '',
    githubJson: JSON.stringify({ type: 'stdio', command: 'npx' }),
  };
  const props = {
    initialServer: server,
    activeWorkflowHarness: 'opencode' as const,
    existingServers: [server],
    initiallyAssignedToWorkflow: true,
    onSave: () => {},
    onClose: () => {},
  };
  const assigned = renderToStaticMarkup(createElement(McpServerModal, props));
  assert.doesNotMatch(assigned, /Assign to active workflow|mcp-assign-workflow-checkbox/);
  assert.match(assigned, /data-testid="mcp-workflow-mismatch-warning"/);
  assert.match(assigned, /remove the assignment in the Editor/);
  const unassigned = renderToStaticMarkup(createElement(McpServerModal, {
    ...props,
    initiallyAssignedToWorkflow: false,
  }));
  assert.doesNotMatch(unassigned, /data-testid="mcp-workflow-mismatch-warning"/);
});
