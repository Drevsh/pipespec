export type DefinitionKind = 'station' | 'agent' | 'skill' | 'workflow';

export interface SkillAttachedFile {
  binaryFileId: string;
  /** Optional sanitized POSIX relative path inside the skill folder (e.g. "scripts/check.py"). */
  relativePath?: string;
}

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
  mandatory?: boolean;
  attachedFiles?: SkillAttachedFile[];
}

export interface BinaryFileAsset {
  id: string;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  tags: string[];
  updatedAt?: string;
}

export interface CanvasStation {
  id: string;
  definitionId: string;
  label: string;
  x: number;
  y: number;
  width?: number;
  agentIds: string[];
  skillIds: string[];
  binaryFileIds?: string[];
  notes?: string;
  optional?: boolean;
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

export interface CanvasPhaseFrame {
  id: string;
  label: string;
  stationIds: string[];
}

export interface CanvasStickyNote {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface CanvasAnnotations {
  phaseFrames: CanvasPhaseFrame[];
  stickyNotes: CanvasStickyNote[];
}

export type WorkflowHarness = 'opencode' | 'github-claude';

export interface WorkflowVariable {
  id: string;
  key: string;
  defaultValue: string;
  description?: string;
}

export type NetworkProtocol = 'http' | 'https' | 'tcp' | 'udp';

export interface NetworkDestination {
  host: string;
  port?: number;
  protocol: NetworkProtocol;
  operations: string[];
  path?: string;
}

export interface WorkflowNetworkPolicy {
  enabled: boolean;
  destinations: NetworkDestination[];
}

export type McpTransportType = 'stdio' | 'http';

export interface McpServerConfig {
  id: string;
  key: string;
  name: string;
  description: string;
  /** Raw JSON object definition inserted under `mcp.servers[key]` in `opencode.json`. */
  opencodeJson?: string;
  /** Raw JSON object definition inserted under `servers[key]` in `.vscode/mcp.json`. */
  githubJson?: string;
  tags?: string[];
  /** Legacy structured fields kept optional for backward-compatible localStorage / pipeline.json migration. */
  transport?: McpTransportType;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  oauth?: boolean;
  disabled?: boolean;
}

export interface WorkflowConfig {
  title: string;
  slug: string;
  description: string;
  executionNotes: string;
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  globalBinaryFileIds?: string[];
  mcpServerIds?: string[];
  workflowTemplateId: string | null;
  workflowPolicyIds?: string[];
  inlineDefinitions: boolean;
  variables?: WorkflowVariable[];
  networkPolicy?: WorkflowNetworkPolicy;
}

export interface PipelineState {
  workflow: WorkflowConfig;
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
  stations: CanvasStation[];
  edges: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
}

export type ExportHarnessPreset =
  | 'generic'
  | 'opencode'
  | 'claude-code'
  | 'github-copilot';

export interface ExportFileEntry {
  path: string;
  content: string;
  category: 'workflow' | 'station' | 'agent' | 'skill' | 'config' | 'asset';
  sizeBytes: number;
  isBinary?: boolean;
  binaryFileId?: string;
  mimeType?: string;
  description?: string;
  storagePath?: string;
  downloadUrl?: string;
}

export type CollectionHarnessPreference = 'auto' | ExportHarnessPreset;

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  workflowIds: string[];
  extraMcpServerIds?: string[];
  extraSkillIds?: string[];
  extraAgentIds?: string[];
  fileIds?: string[];
  preferredHarness: CollectionHarnessPreference;
  updatedAt: string;
}

export type WorkflowCollection = Workspace;
