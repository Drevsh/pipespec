import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialPipelineState, PIPELINE_PRESETS } from '../data/starterLibrary';
import { addWorkflowToWorkspace, createInitialWorkspace } from '../utils/workspaceStore';
import { NewWorkflowModal } from './NewWorkflowModal';
import { WorkflowsView } from './WorkflowsView';

function renderWorkflows(count: number) {
  const activeState = createInitialPipelineState();
  const workspace = createInitialWorkspace(activeState);
  workspace.workflows = Array.from({ length: count }, (_, index) => ({
    id: `workflow-${index}`,
    updatedAt: new Date(2026, 0, index + 1).toISOString(),
    state: {
      ...activeState,
      workflow: {
        ...activeState.workflow,
        title: `Workflow ${index}`,
        slug: `workflow-${index}`,
      },
    },
  }));
  workspace.activeWorkflowId = 'workflow-0';
  return renderToStaticMarkup(
    <WorkflowsView
      workspace={workspace}
      activeState={workspace.workflows[0].state}
      activeHarness="opencode"
      sharedNetworkPolicy={{ enabled: true, destinations: [] }}
      workflowCollections={[{
        id: 'collection-1',
        name: 'Team collection',
        slug: 'team',
        description: '',
        workflowIds: ['workflow-0'],
        preferredHarness: 'auto',
        updatedAt: new Date().toISOString(),
      }]}
      onSwitchWorkflow={() => {}}
      onRenameWorkflow={() => {}}
      onDuplicateWorkflow={() => {}}
      onDeleteWorkflow={() => {}}
      onOpenNewWorkflow={() => {}}
      onOpenImport={() => {}}
      onNotify={() => {}}
    />,
  );
}

test('workflows page omits the WORKFLOW.md header button', () => {
  const first = createInitialPipelineState();
  first.workflow.title = 'First workflow';
  const second = createInitialPipelineState();
  second.workflow.title = 'Second workflow';
  const workspace = addWorkflowToWorkspace(createInitialWorkspace(first), second, undefined, 'second').workspace;
  const html = renderToStaticMarkup(
    <WorkflowsView
      workspace={workspace}
      activeState={second}
      activeHarness="opencode"
      sharedNetworkPolicy={{ enabled: true, destinations: [] }}
      onSwitchWorkflow={() => {}}
      onRenameWorkflow={() => {}}
      onDuplicateWorkflow={() => {}}
      onDeleteWorkflow={() => {}}
      onOpenNewWorkflow={() => {}}
      onOpenImport={() => {}}
      onNotify={() => {}}
    />,
  );
  const header = html.slice(html.indexOf('<h1'), html.indexOf('<aside'));
  assert.doesNotMatch(header, /WORKFLOW\.md/);
  assert.match(html, /workflows-new-button/);
});

test('workflow library initially selects nothing and limits rendered rows', () => {
  const html = renderWorkflows(30);
  assert.match(html, /0 selected/);
  assert.doesNotMatch(html, /data-testid="preview-merged-workflows-btn"/);
  assert.equal((html.match(/data-testid="workflow-row-/g) || []).length, 25);
  assert.match(html, /Page 1 of 2/);
  assert.match(html, /Search collections/);
  assert.match(html, /Team collection/);
  assert.doesNotMatch(html, /data-testid="workflow-collections-section"/);
});

test('new workflow dialog offers the selected template in the current editor', () => {
  const html = renderToStaticMarkup(
    <NewWorkflowModal
      definitions={[]}
      initialHarness="opencode"
      initialPresetId={PIPELINE_PRESETS[0].id}
      onCreate={() => {}}
      onLoadPreset={() => {}}
      onClose={() => {}}
    />,
  );
  assert.match(html, /Load into current editor/);
  assert.match(html, /Replace the current editor workflow/);
});
