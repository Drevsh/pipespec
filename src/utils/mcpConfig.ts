export {
  sanitizeMcpServerKey,
  translateValueForOpenCode,
  translateValueForCopilot,
  translateValueForClaude,
} from '../features/mcp/mcpHelpers.ts';

export {
  STARTER_MCP_SERVERS,
  MCP_SERVER_TEMPLATES,
  type McpServerTemplate,
} from '../features/mcp/mcpTemplates.ts';

export {
  normalizeMcpServer,
  validateOpenCodeMcpJson,
  validateGithubMcpJson,
  evaluateMcpServer,
  validateMcpServer,
  formatMcpJsonString,
  convertOpenCodeJsonToGithubJson,
  convertGithubJsonToOpenCodeJson,
  summarizeMcpServerTarget,
  type McpConfigTarget,
  type McpJsonValidationResult,
  type McpServerEvaluation,
} from '../features/mcp/mcpValidation.ts';

export {
  checkMcpServerHarnessCompatibility,
  evaluateMcpExportCompatibility,
  type McpHarnessCompatibility,
  type McpExportCompatibilityIssue,
  type McpExportCompatibilityReport,
} from '../features/mcp/mcpCompatibility.ts';

export {
  generateOpenCodeMcpJson,
  generateCopilotMcpJson,
  generateClaudeMcpJson,
  getMcpConfigPathsForHarness,
  buildMcpExportFiles,
  parseMcpConfigJson,
  isMcpConfigFilename,
  mergeMcpServers,
  type BuildMcpExportOptions,
} from '../features/mcp/mcpSerializer.ts';
