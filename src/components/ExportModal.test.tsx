import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState } from '../data/starterLibrary';
import { ExportModal } from './ExportModal';

function renderExport(isPublished: boolean, harness: 'opencode' | 'claude-code') {
  return renderToStaticMarkup(
    <ExportModal
      state={createInitialPipelineState()}
      workflowId="workflow-123"
      isPublished={isPublished}
      harness={harness}
      onChangeHarness={() => {}}
      onToggleInlineDefinitions={() => {}}
      onReviewDefinition={() => {}}
      onClose={() => {}}
    />,
  );
}

test('footer has a command dropdown and a consistently labelled zip download', () => {
  for (const harness of ['opencode', 'claude-code'] as const) {
    const html = renderExport(true, harness);
    const footer = html.slice(html.indexOf('data-testid="export-footer"'));
    assert.match(footer, /aria-expanded="false" aria-controls="export-command-menu"/);
    assert.match(footer, /id="export-command-menu" hidden=""/);
    assert.match(footer, /Copy Bash command/);
    assert.match(footer, /Copy PowerShell command/);
    assert.match(footer, /Download \(\.zip\)/);
    assert.doesNotMatch(footer, />WORKFLOW\.md<\/button>|curl -fSL|Invoke-WebRequest/);
  }
});

test('unpublished workflow prompts publication and disables copy buttons', () => {
  const html = renderExport(false, 'opencode');
  assert.match(html, /Publish this workflow/);
  const footer = html.slice(html.indexOf('data-testid="export-footer"'));
  assert.match(footer, /disabled=""[^>]*>Copy Bash command/);
  assert.match(footer, /disabled=""[^>]*>Copy PowerShell command/);
});
