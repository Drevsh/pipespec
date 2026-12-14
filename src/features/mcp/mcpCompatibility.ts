import type {
  ExportHarnessPreset,
  McpServerConfig,
  WorkflowHarness,
} from '../../types/pipeline.ts';
import { evaluateMcpServer, type McpConfigTarget } from './mcpValidation.ts';

export interface McpHarnessCompatibility {
  supported: boolean;
  hasSchemaWarnings: boolean;
  missingTargets: McpConfigTarget[];
  warnings: string[];
}

export interface McpExportCompatibilityIssue {
  server: McpServerConfig;
  severity: 'warning' | 'error';
  kind: 'unsupported-harness' | 'schema-warning';
  missingTargets: McpConfigTarget[];
  messages: string[];
}

export interface McpExportCompatibilityReport {
  checkedCount: number;
  unsupportedCount: number;
  warningCount: number;
  issues: McpExportCompatibilityIssue[];
}

/**
 * Checks whether an MCP server supports a given workflow or export harness.
 */
export function checkMcpServerHarnessCompatibility(
  server: McpServerConfig,
  harness: WorkflowHarness | ExportHarnessPreset,
): McpHarnessCompatibility {
  const evalResult = evaluateMcpServer(server);

  if (harness === 'opencode') {
    const supported = evalResult.supportsOpenCode;
    return {
      supported,
      hasSchemaWarnings: supported && evalResult.opencode.warnings.length > 0,
      missingTargets: supported ? [] : ['opencode'],
      warnings: supported
        ? evalResult.opencode.warnings
        : [
            evalResult.opencode.parseError ||
              `"${server.name}" has no OpenCode (opencode.json) configuration.`,
          ],
    };
  }

  if (
    harness === 'github-claude' ||
    harness === 'github-copilot' ||
    harness === 'claude-code'
  ) {
    const supported = evalResult.supportsGithub;
    return {
      supported,
      hasSchemaWarnings: supported && evalResult.github.warnings.length > 0,
      missingTargets: supported ? [] : ['github'],
      warnings: supported
        ? evalResult.github.warnings
        : [
            evalResult.github.parseError ||
              `"${server.name}" has no GitHub Copilot (.vscode/mcp.json) configuration.`,
          ],
    };
  }

  // Generic preset: compatible if at least one config exists, warn if either is missing
  const missingTargets: McpConfigTarget[] = [];
  if (!evalResult.supportsOpenCode) missingTargets.push('opencode');
  if (!evalResult.supportsGithub) missingTargets.push('github');
  const supported = evalResult.supportsOpenCode || evalResult.supportsGithub;
  const warnings = [...evalResult.opencode.warnings, ...evalResult.github.warnings];
  return {
    supported,
    hasSchemaWarnings: warnings.length > 0,
    missingTargets,
    warnings,
  };
}

/**
 * Evaluates all MCP servers slated for export against the chosen export harness
 * and dual-export setting, surfacing unsupported servers and schema warnings.
 */
export function evaluateMcpExportCompatibility(
  servers: McpServerConfig[],
  harness: ExportHarnessPreset,
  includeBothCopilotAndOpenCode = true,
): McpExportCompatibilityReport {
  const issues: McpExportCompatibilityIssue[] = [];
  let unsupportedCount = 0;
  let warningCount = 0;

  for (const server of servers) {
    const evalResult = evaluateMcpServer(server);
    const primaryCheck = checkMcpServerHarnessCompatibility(server, harness);

    if (!primaryCheck.supported) {
      unsupportedCount += 1;
      const targetName =
        harness === 'opencode'
          ? 'OpenCode (opencode.json)'
          : harness === 'github-copilot'
            ? 'GitHub Copilot (.vscode/mcp.json)'
            : harness === 'claude-code'
              ? 'Claude Code (.mcp.json / GitHub config)'
              : 'any harness';
      issues.push({
        server,
        severity: 'error',
        kind: 'unsupported-harness',
        missingTargets: primaryCheck.missingTargets,
        messages: [
          `"${server.name}" (${server.key}) has no configuration for ${targetName} and will be omitted from this export.`,
        ],
      });
      continue;
    }

    const messages: string[] = [];
    const missingTargets: McpConfigTarget[] = [];

    if (includeBothCopilotAndOpenCode) {
      if (!evalResult.supportsOpenCode) {
        missingTargets.push('opencode');
        messages.push(`Missing OpenCode (opencode.json) definition — omitted from opencode.json.`);
      }
      if (!evalResult.supportsGithub) {
        missingTargets.push('github');
        messages.push(`Missing GitHub Copilot (.vscode/mcp.json) definition — omitted from .vscode/mcp.json.`);
      }
    }

    if (
      evalResult.supportsOpenCode &&
      (includeBothCopilotAndOpenCode || harness === 'opencode' || harness === 'generic')
    ) {
      for (const w of evalResult.opencode.warnings) {
        messages.push(`OpenCode: ${w}`);
      }
    }
    if (
      evalResult.supportsGithub &&
      (includeBothCopilotAndOpenCode ||
        harness === 'github-copilot' ||
        harness === 'claude-code' ||
        harness === 'generic')
    ) {
      for (const w of evalResult.github.warnings) {
        messages.push(`GitHub Copilot: ${w}`);
      }
    }

    if (messages.length > 0) {
      warningCount += 1;
      issues.push({
        server,
        severity: 'warning',
        kind: missingTargets.length > 0 ? 'unsupported-harness' : 'schema-warning',
        missingTargets,
        messages,
      });
    }
  }

  return {
    checkedCount: servers.length,
    unsupportedCount,
    warningCount,
    issues,
  };
}
