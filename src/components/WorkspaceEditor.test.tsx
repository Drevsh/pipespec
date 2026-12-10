import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkspaceEditor } from './WorkspaceEditor';
import type { BinaryFileAsset } from '../types/pipeline';
import { PIPELINE_PRESETS } from '../data/starterLibrary';

const file: BinaryFileAsset = {
  id: 'file-brief', name: 'Project brief', filename: 'brief.pdf', description: 'Shared reference',
  mimeType: 'application/pdf', sizeBytes: 12, storagePath: 'files/brief.pdf',
  downloadUrl: 'https://example.com/brief.pdf', tags: [],
};

test('workspace editor supports resource tabs and selected files without requiring workflows', () => {
  const html = renderToStaticMarkup(
    <WorkspaceEditor
      initialCollection={{ id: 'col-resources', name: 'Resources', slug: 'resources', description: '', workflowIds: [], fileIds: [file.id], preferredHarness: 'auto', updatedAt: '' }}
      workflows={[]} availableSkills={[]} availableMcpServers={[]} availableFiles={[file]}
      initialTab="files" onSave={async () => 'col-resources'} onSaved={() => {}} onClose={() => {}}
    />,
  );
  assert.match(html, /aria-label="Edit workspace"/);
  assert.doesNotMatch(html, /role="dialog"/);
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>Files \(1\)/);
  assert.match(html, /Project brief/);
  assert.match(html, /type="checkbox"[^>]*checked/);
  assert.doesNotMatch(html, /Select at least one workflow/);
});

test('workspace editor reports missing files instead of dropping their membership silently', () => {
  const html = renderToStaticMarkup(
    <WorkspaceEditor
      initialCollection={{ id: 'col-resources', name: 'Resources', slug: 'resources', description: '', workflowIds: [], fileIds: ['missing'], preferredHarness: 'auto', updatedAt: '' }}
      workflows={[]} availableSkills={[]} availableMcpServers={[]} initialTab="files"
      onSave={async () => 'col-resources'} onSaved={() => {}} onClose={() => {}}
    />,
  );
  assert.match(html, /Unavailable file \(missing\)/);
  assert.match(html, /Remove from workspace/);
});

test('workspace creation uses a full-page stepper rather than a modal', () => {
  const html = renderToStaticMarkup(
    <WorkspaceEditor initialCollection={null} workflows={[]} availableSkills={[]} availableMcpServers={[]}
      onSave={async () => 'created'} onSaved={() => {}} onClose={() => {}} />,
  );
  assert.match(html, /aria-label="Workspace creation steps"/);
  assert.match(html, /aria-current="step"[^>]*>1\. Details/);
  assert.match(html, /2\. Resources/);
  assert.match(html, /3\. Review/);
  assert.match(html, />Next</);
  assert.doesNotMatch(html, /role="dialog"|aria-modal|max-h-\[90dvh\]/);
});

test('workspace lists all available resources but selects and counts only direct workspace assignments', () => {
  const state = PIPELINE_PRESETS[0].build('opencode');
  const agent = { ...state.definitions.find((definition) => definition.kind === 'agent')!, id: 'global-agent', name: 'Global agent' };
  const skill = { ...state.definitions.find((definition) => definition.kind === 'skill')!, id: 'global-skill', name: 'Global skill' };
  const server = { ...state.mcpServers![0], id: 'global-server', name: 'Global server' };
  const workflowAgent = { ...agent, id: 'workflow-agent', name: 'Workflow-only agent' };
  const workflowSkill = { ...skill, id: 'workflow-skill', name: 'Workflow-only skill' };
  const workflowServer = { ...server, id: 'workflow-server', key: 'workflow-server', name: 'Workflow-only server' };
  const workflowFile = { ...file, id: 'workflow-file', name: 'Workflow-only file' };
  state.workflow.globalAgentIds = [agent.id, workflowAgent.id];
  state.workflow.globalSkillIds = [skill.id, workflowSkill.id];
  state.workflow.mcpServerIds = [server.id, workflowServer.id];
  state.workflow.globalBinaryFileIds = [file.id, workflowFile.id];
  state.definitions = [agent, skill, workflowAgent, workflowSkill];
  state.mcpServers = [server, workflowServer];
  state.binaryFiles = [file, workflowFile];
  const html = renderToStaticMarkup(
    <WorkspaceEditor initialTab="agents"
      initialCollection={{ id: 'team', name: 'Team', slug: 'team', description: '', workflowIds: ['workflow'],
        extraAgentIds: [agent.id], extraSkillIds: [skill.id], extraMcpServerIds: [server.id], fileIds: [file.id],
        preferredHarness: 'auto', updatedAt: '' }}
      workflows={[{ id: 'workflow', state, updatedAt: '' }]} availableAgents={[agent, workflowAgent]}
      availableSkills={[skill, workflowSkill]} availableMcpServers={[server, workflowServer]} availableFiles={[file, workflowFile]}
      onSave={async () => 'team'} onSaved={() => {}} onClose={() => {}} />,
  );
  assert.match(html, /Global agent/);
  assert.match(html, /Global skill/);
  assert.match(html, /Global server/);
  assert.match(html, /Project brief/);
  const labels = html.match(/<label\b[^>]*>[\s\S]*?<\/label>/g) || [];
  for (const name of ['Global agent', 'Global skill', 'Global server', 'Project brief']) {
    assert.match(labels.find((label) => label.includes(name))!, /<input[^>]*checked=""/);
  }
  for (const resource of ['agent', 'skill', 'server', 'file']) {
    const label = labels.find((row) => row.includes(`Workflow-only ${resource}`));
    assert.ok(label, `Workflow-only ${resource} remains available`);
    assert.doesNotMatch(label, /<input[^>]*checked/);
  }
  assert.doesNotMatch(html, /Included by workflow|>Add (agents|skills|MCP servers|files)<|Done adding/);
  for (const label of ['Agents', 'Skills', 'MCP servers', 'Files']) {
    assert.ok(html.includes(`${label} (1)`));
  }
  for (const label of ['agents', 'skills', 'MCP servers']) {
    assert.ok(html.includes(`aria-label="Search workspace ${label}"`));
  }
});
