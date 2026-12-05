export type DefinitionKind = 'station' | 'agent' | 'skill' | 'workflow';

export interface MarkdownDefinition {
  id: string;
  kind: DefinitionKind;
  name: string;
  filename: string;
  description: string;
  content: string;
  tags: string[];
  inputs?: string[];
  outputs?: string[];
}

export interface CanvasStation {
  id: string;
  definitionId: string;
  label: string;
  x: number;
  y: number;
  agentIds: string[];
  skillIds: string[];
  notes?: string;
}

export type EdgeConditionType = 'default' | 'on-pass' | 'on-fail' | 'retry';

export interface PipelineEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  conditionType?: EdgeConditionType;
  requiresApproval?: boolean;
  approvalPrompt?: string;
  maxRetries?: number;
}

export type WorkflowHarness = 'opencode' | 'github-claude';

export interface WorkflowVariable {
  id: string;
  key: string;
  defaultValue: string;
  description?: string;
}

export interface WorkflowConfig {
  title: string;
  slug: string;
  description: string;
  executionNotes: string;
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  workflowTemplateId: string | null;
  inlineDefinitions: boolean;
  variables?: WorkflowVariable[];
}

export interface PipelineState {
  workflow: WorkflowConfig;
  definitions: MarkdownDefinition[];
  stations: CanvasStation[];
  edges: PipelineEdge[];
}

export type ExportHarnessPreset =
  | 'generic'
  | 'opencode'
  | 'claude-code'
  | 'github-copilot';

export interface ExportFileEntry {
  path: string;
  content: string;
  category: 'workflow' | 'station' | 'agent' | 'skill' | 'config';
  sizeBytes: number;
}
