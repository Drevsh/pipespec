import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Eye,
  Globe,
  Pencil,
  Plus,
  Server,
} from 'lucide-react';
import type { McpServerConfig, WorkflowHarness } from '../../types/pipeline';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../../utils/mcpConfig';

interface SidebarMcpSectionProps {
  mcpServers: McpServerConfig[];
  workflowMcpServerIds: string[];
  targetHarness: WorkflowHarness;
  harnessLabel: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  canContribute: boolean;
  canEditMcpServer?: (serverId: string) => boolean;
  selectedTag: string | null;
  onToggleTag: (tag: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onToggleWorkflowMcpServer?: (serverId: string) => void;
}

export function SidebarMcpSection({
  mcpServers,
  workflowMcpServerIds,
  targetHarness,
  harnessLabel,
  isExpanded,
  onToggleExpand,
  canContribute,
  canEditMcpServer,
  selectedTag,
  onToggleTag,
  onCreateMcpServer,
  onEditMcpServer,
  onToggleWorkflowMcpServer,
}: SidebarMcpSectionProps) {
  return (
    <section data-testid="library-section-mcp">
      <div className="sticky top-0 z-10 h-8 px-2.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
        <button
          type="button"
          data-testid="toggle-section-mcp"
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 min-w-0 flex-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          {isExpanded ? (
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
            MCP Servers
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
            {mcpServers.length}
          </span>
        </button>

        {onCreateMcpServer && (
          <button
            type="button"
            data-testid="add-mcp-server-button"
            onClick={onCreateMcpServer}
            aria-label="Add MCP server"
            title={
              canContribute
                ? 'Add MCP server'
                : 'Sign in with Google to add an MCP server'
            }
            className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 ${
              canContribute
                ? 'text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
          {mcpServers.length === 0 ? (
            <div className="px-3.5 py-3 text-[11px] text-slate-400 dark:text-slate-500">
              No MCP servers configured. Click + to add one.
            </div>
          ) : (
            mcpServers.map((server) => {
              const assigned = workflowMcpServerIds.includes(server.id);
              const evalRes = evaluateMcpServer(server);
              const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
              const unsupportedAssigned = assigned && !compat.supported;
              const unsupportedUnassigned = !assigned && !compat.supported;
              const targetSummary =
                evalRes.supportsOpenCode && evalRes.supportsGithub
                  ? 'OC · GH'
                  : evalRes.supportsOpenCode
                    ? 'OC only'
                    : evalRes.supportsGithub
                      ? 'GH only'
                      : 'no cfg';
              const hasAnyWarning = unsupportedAssigned || compat.hasSchemaWarnings;

              return (
                <div
                  key={server.id}
                  data-testid={`library-mcp-${server.id}`}
                  className={`group px-2.5 py-2 transition-colors ${
                    unsupportedAssigned
                      ? 'bg-amber-50/70 dark:bg-amber-950/25 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                      : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-start gap-1.5">
                    <Server
                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                        unsupportedAssigned
                          ? 'text-amber-600 dark:text-amber-400'
                          : assigned
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {server.name}
                          </span>
                          {hasAnyWarning && (
                            <button
                              type="button"
                              data-testid={`mcp-warning-icon-${server.id}`}
                              onClick={() => onEditMcpServer?.(server)}
                              title={compat.warnings[0] || `MCP warning for ${harnessLabel}`}
                              aria-label={`MCP warning for ${server.name}: ${compat.warnings[0] || 'Check JSON schema'}`}
                              className="text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 shrink-0"
                            >
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {onEditMcpServer && (
                          <button
                            type="button"
                            onClick={() => onEditMcpServer(server)}
                            aria-label={
                              !canEditMcpServer || canEditMcpServer(server.id)
                                ? `Edit MCP server ${server.name}`
                                : `View MCP server ${server.name}`
                            }
                            title={
                              !canEditMcpServer || canEditMcpServer(server.id)
                                ? `Edit ${server.key}`
                                : `Inspect ${server.key}`
                            }
                            className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors opacity-70 xl:opacity-0 xl:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
                          >
                            {!canEditMcpServer || canEditMcpServer(server.id) ? (
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Eye className="w-3 h-3" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span
                          title={`${server.key} · ${summarizeMcpServerTarget(server)}`}
                          className="min-w-0 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate"
                        >
                          {targetSummary} · {server.key}
                        </span>

                        {onToggleWorkflowMcpServer && (
                          <button
                            type="button"
                            data-testid={`toggle-workflow-mcp-${server.id}`}
                            aria-pressed={assigned}
                            disabled={unsupportedUnassigned}
                            onClick={() => onToggleWorkflowMcpServer(server.id)}
                            title={
                              unsupportedUnassigned
                                ? `Missing ${harnessLabel} JSON configuration — click edit to add one`
                                : unsupportedAssigned
                                  ? `Assigned but missing ${harnessLabel} JSON configuration — click to remove`
                                  : undefined
                            }
                            aria-label={
                              assigned
                                ? `Remove MCP server ${server.name} from workflow`
                                : unsupportedUnassigned
                                  ? `${server.name} does not support ${harnessLabel}`
                                  : `Assign MCP server ${server.name} to workflow`
                            }
                            className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              unsupportedAssigned
                                ? 'text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/50 hover:bg-amber-200/70 dark:hover:bg-amber-900/70'
                                : unsupportedUnassigned
                                  ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                                  : assigned
                                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/70'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {unsupportedAssigned ? (
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Globe className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>
                              {unsupportedAssigned
                                ? 'Unsupported'
                                : unsupportedUnassigned
                                  ? `No ${targetHarness === 'opencode' ? 'OC' : 'GH'} cfg`
                                  : assigned
                                    ? 'Workflow ✓'
                                    : '+ Workflow'}
                            </span>
                          </button>
                        )}
                      </div>

                      {server.tags && server.tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {server.tags.map((tag) => {
                            const isActive = selectedTag === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={isActive}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTag(tag);
                                }}
                                className={`font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:underline ${
                                  isActive
                                    ? 'font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2'
                                    : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
                                }`}
                              >
                                #{tag}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
