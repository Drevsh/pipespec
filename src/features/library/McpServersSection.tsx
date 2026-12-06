import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Pencil,
  Server,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { McpServerConfig, WorkflowHarness } from '../../types/pipeline';
import { getWorkflowHarnessLabel } from '../../utils/frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../../utils/mcpConfig';
import { getTagColors } from '../../utils/tagColors';

interface McpServersSectionProps {
  servers: McpServerConfig[];
  workflowMcpServerIds: string[];
  activeWorkflowHarness: WorkflowHarness;
  selectedTag: string | null;
  canEditMcpServer?: (serverId: string) => boolean;
  canDeleteMcpServer?: (serverId: string) => boolean;
  onToggleTag: (tag: string) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onDeleteMcpServer?: (serverId: string) => void;
}

export function McpServersSection({
  servers,
  workflowMcpServerIds,
  activeWorkflowHarness,
  selectedTag,
  canEditMcpServer,
  canDeleteMcpServer,
  onToggleTag,
  onToggleWorkflowMcp,
  onEditMcpServer,
  onDeleteMcpServer,
}: McpServersSectionProps) {
  return (
    <>
      {/* MCP Mobile Stacked List (< md) */}
      <div className="md:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {servers.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            No MCP servers match your current filter.
          </div>
        ) : (
          servers.map((srv) => {
            const assigned = workflowMcpServerIds.includes(srv.id);
            const evalRes = evaluateMcpServer(srv);
            const compat = checkMcpServerHarnessCompatibility(srv, activeWorkflowHarness);
            const unsupportedAssigned = assigned && !compat.supported;
            const unsupportedUnassigned = !assigned && !compat.supported;

            return (
              <div
                key={srv.id}
                className={`p-4 space-y-2.5 ${
                  unsupportedAssigned ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {srv.name}
                      </span>
                    </div>
                    {srv.description && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {srv.description}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                      !evalRes.opencode.configured
                        ? 'text-slate-400 dark:text-slate-500'
                        : evalRes.opencode.parseError
                          ? 'text-red-700 dark:text-red-400'
                          : evalRes.opencode.warnings.length > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {evalRes.opencode.configured ? (
                      evalRes.opencode.parseError ? (
                        <XCircle className="w-3 h-3" aria-hidden="true" />
                      ) : evalRes.opencode.warnings.length > 0 ? (
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      )
                    ) : null}
                    OpenCode
                    {!evalRes.opencode.configured
                      ? ' —'
                      : evalRes.opencode.warnings.length > 0
                        ? ` (${evalRes.opencode.warnings.length}w)`
                        : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                      !evalRes.github.configured
                        ? 'text-slate-400 dark:text-slate-500'
                        : evalRes.github.parseError
                          ? 'text-red-700 dark:text-red-400'
                          : evalRes.github.warnings.length > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {evalRes.github.configured ? (
                      evalRes.github.parseError ? (
                        <XCircle className="w-3 h-3" aria-hidden="true" />
                      ) : evalRes.github.warnings.length > 0 ? (
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      )
                    ) : null}
                    GitHub
                    {!evalRes.github.configured
                      ? ' —'
                      : evalRes.github.warnings.length > 0
                        ? ` (${evalRes.github.warnings.length}w)`
                        : ''}
                  </span>
                </div>

                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {srv.key} · {summarizeMcpServerTarget(srv)}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {onToggleWorkflowMcp && (
                    <button
                      type="button"
                      disabled={unsupportedUnassigned}
                      onClick={() => onToggleWorkflowMcp(srv.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        unsupportedAssigned
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                          : unsupportedUnassigned
                            ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                            : assigned
                              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {unsupportedAssigned && (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {unsupportedAssigned
                        ? 'Unsupported · Remove'
                        : unsupportedUnassigned
                          ? `Unsupported (${getWorkflowHarnessLabel(activeWorkflowHarness)})`
                          : assigned
                            ? 'Assigned to Workflow ✓'
                            : '+ Assign to Workflow'}
                    </button>
                  )}
                  <div className="flex items-center gap-1.5">
                    {onEditMcpServer && (
                      <button
                        type="button"
                        onClick={() => onEditMcpServer(srv)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                      >
                        {!canEditMcpServer || canEditMcpServer(srv.id) ? (
                          <>
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            Edit
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            View
                          </>
                        )}
                      </button>
                    )}
                    {onDeleteMcpServer && (!canDeleteMcpServer || canDeleteMcpServer(srv.id)) && (
                      <button
                        type="button"
                        onClick={() => onDeleteMcpServer(srv.id)}
                        aria-label={`Delete MCP server ${srv.name}`}
                        className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-slate-500 hover:text-red-600 border border-slate-200 dark:border-slate-700 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* MCP High-Density Table (md+) */}
      <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-2.5 pl-4 pr-3 w-[32%]">Server Name &amp; Key</th>
              <th className="py-2.5 px-3 w-[19%]">Targets &amp; Schema</th>
              <th className="py-2.5 px-3 w-[23%]">Command / Endpoint</th>
              <th className="py-2.5 px-3 w-[14%]">Workflow</th>
              <th className="py-2.5 pl-3 pr-4 w-[12%] text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {servers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-400 dark:text-slate-500">
                  No MCP servers configured. Click &ldquo;New MCP Server&rdquo; to add one.
                </td>
              </tr>
            ) : (
              servers.map((srv) => {
                const assigned = workflowMcpServerIds.includes(srv.id);
                const evalRes = evaluateMcpServer(srv);
                const compat = checkMcpServerHarnessCompatibility(srv, activeWorkflowHarness);
                const unsupportedAssigned = assigned && !compat.supported;
                const unsupportedUnassigned = !assigned && !compat.supported;

                return (
                  <tr
                    key={srv.id}
                    className={
                      unsupportedAssigned
                        ? 'bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50/80 dark:hover:bg-amber-950/35 transition-colors'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors'
                    }
                  >
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Server className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {srv.name}
                        </span>
                        <code className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 shrink-0">
                          ({srv.key})
                        </code>
                      </div>
                      {srv.description && (
                        <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {srv.description}
                        </div>
                      )}
                      {srv.tags && srv.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {srv.tags.map((tag) => {
                            const palette = getTagColors(tag);
                            const active = selectedTag === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => onToggleTag(tag)}
                                className={`px-1.5 py-px font-mono text-[10.5px] rounded border transition-colors ${
                                  active ? palette.inlineActive : palette.inline
                                }`}
                              >
                                #{tag}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                            !evalRes.opencode.configured
                              ? 'text-slate-400 dark:text-slate-500'
                              : evalRes.opencode.parseError
                                ? 'text-red-700 dark:text-red-400'
                                : evalRes.opencode.warnings.length > 0
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {evalRes.opencode.configured ? (
                            evalRes.opencode.parseError ? (
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                            ) : evalRes.opencode.warnings.length > 0 ? (
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            )
                          ) : null}
                          OpenCode
                          {!evalRes.opencode.configured
                            ? ' —'
                            : evalRes.opencode.warnings.length > 0
                              ? ` (${evalRes.opencode.warnings.length}w)`
                              : ''}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                            !evalRes.github.configured
                              ? 'text-slate-400 dark:text-slate-500'
                              : evalRes.github.parseError
                                ? 'text-red-700 dark:text-red-400'
                                : evalRes.github.warnings.length > 0
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {evalRes.github.configured ? (
                            evalRes.github.parseError ? (
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                            ) : evalRes.github.warnings.length > 0 ? (
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            )
                          ) : null}
                          GitHub
                          {!evalRes.github.configured
                            ? ' —'
                            : evalRes.github.warnings.length > 0
                              ? ` (${evalRes.github.warnings.length}w)`
                              : ''}
                        </span>
                      </div>
                    </td>
                    <td
                      title={summarizeMcpServerTarget(srv)}
                      className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate"
                    >
                      {summarizeMcpServerTarget(srv)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {onToggleWorkflowMcp && (
                        <button
                          type="button"
                          disabled={unsupportedUnassigned}
                          title={
                            unsupportedUnassigned
                              ? `Add a ${getWorkflowHarnessLabel(activeWorkflowHarness)} JSON config before assigning`
                              : undefined
                          }
                          onClick={() => onToggleWorkflowMcp(srv.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                            unsupportedAssigned
                              ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                              : unsupportedUnassigned
                                ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                : assigned
                                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          {unsupportedAssigned && (
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          {unsupportedAssigned
                            ? 'Unsupported'
                            : unsupportedUnassigned
                              ? `No ${activeWorkflowHarness === 'opencode' ? 'OC' : 'GH'} cfg`
                              : assigned
                                ? 'Assigned ✓'
                                : '+ Assign'}
                        </button>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onEditMcpServer && (
                          <button
                            type="button"
                            onClick={() => onEditMcpServer(srv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                          >
                            {!canEditMcpServer || canEditMcpServer(srv.id) ? (
                              <>
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                Edit
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" aria-hidden="true" />
                                View
                              </>
                            )}
                          </button>
                        )}
                        {onDeleteMcpServer && (!canDeleteMcpServer || canDeleteMcpServer(srv.id)) && (
                          <button
                            type="button"
                            onClick={() => onDeleteMcpServer(srv.id)}
                            aria-label={`Delete MCP server ${srv.name}`}
                            className="inline-flex items-center p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
