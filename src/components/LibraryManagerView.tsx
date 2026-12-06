import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Server,
  Tag,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import { getExportFolder } from '../utils/markdownParser';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from '../utils/frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../utils/mcpConfig';
import { getTagColors } from '../utils/tagColors';

interface LibraryManagerViewProps {
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  workflowMcpServerIds?: string[];
  activeWorkflowHarness: WorkflowHarness;
  onUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => void;
  onCreateNew: (kind: DefinitionKind) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onDeleteDefinition: (defId: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onDeleteMcpServer?: (serverId: string) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
}

const KIND_DISPLAY: Record<DefinitionKind, string> = {
  station: 'Station',
  agent: 'AI Agent',
  skill: 'Skill',
  workflow: 'Workflow Policy',
};

export function LibraryManagerView({
  definitions,
  mcpServers = [],
  workflowMcpServerIds = [],
  activeWorkflowHarness,
  onUploadFiles,
  onCreateNew,
  onEditDefinition,
  onDeleteDefinition,
  onCreateMcpServer,
  onEditMcpServer,
  onDeleteMcpServer,
  onToggleWorkflowMcp,
}: LibraryManagerViewProps) {
  const [filter, setFilter] = useState<'all' | DefinitionKind | 'mcp'>('all');
  const [harnessFilter, setHarnessFilter] = useState<'all' | WorkflowHarness>('all');
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isMcpTab = filter === 'mcp';
  const isSubTab = filter !== 'all' && filter !== 'mcp';

  const filtered = useMemo(() => {
    if (isMcpTab) return [];
    const rawQ = query.trim().toLowerCase();
    const cleanTagQ = rawQ.replace(/^#+/, '');
    return definitions.filter((d) => {
      if (filter !== 'all' && d.kind !== filter) return false;
      if (harnessFilter !== 'all' && !isDefinitionCompatibleWithHarness(d, harnessFilter)) {
        return false;
      }
      if (selectedTag && !(d.tags || []).includes(selectedTag)) return false;
      if (!rawQ) return true;
      const matchesTag = (d.tags || []).some((t) => t.toLowerCase().includes(cleanTagQ));
      if (rawQ.startsWith('#')) return matchesTag;
      return (
        d.name.toLowerCase().includes(rawQ) ||
        d.filename.toLowerCase().includes(rawQ) ||
        d.description.toLowerCase().includes(rawQ) ||
        matchesTag
      );
    });
  }, [definitions, filter, isMcpTab, harnessFilter, query, selectedTag]);

  const filteredMcp = useMemo(() => {
    const rawQ = query.trim().toLowerCase();
    const cleanTagQ = rawQ.replace(/^#+/, '');
    return mcpServers.filter((srv) => {
      if (selectedTag && !(srv.tags || []).includes(selectedTag)) return false;
      if (!rawQ) return true;
      const matchesTag = (srv.tags || []).some((t) => t.toLowerCase().includes(cleanTagQ));
      if (rawQ.startsWith('#')) return matchesTag;
      return (
        srv.name.toLowerCase().includes(rawQ) ||
        srv.key.toLowerCase().includes(rawQ) ||
        srv.description.toLowerCase().includes(rawQ) ||
        summarizeMcpServerTarget(srv).toLowerCase().includes(rawQ) ||
        matchesTag
      );
    });
  }, [mcpServers, query, selectedTag]);

  const validationById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateDefinitionFrontmatter>>();
    for (const def of definitions) {
      if (def.kind === 'skill' || def.kind === 'agent') {
        map.set(def.id, validateDefinitionFrontmatter(def.kind, def.content));
      }
    }
    return map;
  }, [definitions]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (isSubTab && e.dataTransfer.files?.length) {
      onUploadFiles(e.dataTransfer.files, filter);
    }
  };

  const renderValidationSummary = (def: MarkdownDefinition) => {
    const report = validationById.get(def.id);
    if (!report) {
      return <span className="text-[11px] text-slate-400 dark:text-slate-500">—</span>;
    }

    const renderSpecChip = (
      shortLabel: string,
      valid: boolean,
      errCount: number,
      warnCount: number,
    ) => (
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] ${
          !valid
            ? 'text-red-700 dark:text-red-400'
            : warnCount > 0
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400'
        }`}
      >
        {!valid ? (
          <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : warnCount > 0 ? (
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        )}
        {shortLabel}
        {errCount > 0 ? ` (${errCount} err)` : warnCount > 0 ? ` (${warnCount}w)` : ''}
      </span>
    );

    return (
      <div className="flex flex-wrap items-center gap-2.5">
        {renderSpecChip(
          'OpenCode',
          report.opencode.valid,
          report.opencode.errors.length,
          report.opencode.warnings.length,
        )}
        {renderSpecChip(
          'GH/Claude',
          report.githubClaude.valid,
          report.githubClaude.errors.length,
          report.githubClaude.warnings.length,
        )}
      </div>
    );
  };

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Markdown Library
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Organize stations, AI agents, skills, workflow policies, and MCP servers with OpenCode &amp; GitHub Copilot export support.
            </p>
          </div>
          {isMcpTab && onCreateMcpServer ? (
            <button
              type="button"
              data-testid="library-new-mcp-button"
              onClick={onCreateMcpServer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New MCP Server
            </button>
          ) : (
            isSubTab && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload {KIND_DISPLAY[filter]} .md
                </button>
                <button
                  type="button"
                  onClick={() => onCreateNew(filter)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New {KIND_DISPLAY[filter]}
                </button>
              </div>
            )
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".md,.markdown,.txt"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length && isSubTab) {
                onUploadFiles(e.target.files, filter);
                e.target.value = '';
              }
            }}
          />
        </div>

        {/* Sub-tab Filter + Search toolbar */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Library category sub-tabs"
              className="grid grid-cols-3 sm:inline-flex sm:items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md w-full sm:w-auto"
            >
              {(['all', 'station', 'agent', 'skill', 'workflow', 'mcp'] as const).map((tab) => (
                <button
                  key={tab}
                  role="tab"
                  data-testid={`library-tab-${tab}`}
                  aria-selected={filter === tab}
                  type="button"
                  onClick={() => {
                    setFilter(tab);
                    setSelectedTag(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'mcp' ? '' : 'capitalize'
                  } ${
                    filter === tab
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab === 'all'
                    ? 'All Files'
                    : tab === 'mcp'
                      ? `MCP Servers (${mcpServers.length})`
                      : `${tab}s`}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {!isMcpTab && (
                <select
                  aria-label="Filter library by harness compatibility"
                  value={harnessFilter}
                  onChange={(e) => setHarnessFilter(e.target.value as 'all' | WorkflowHarness)}
                  className="px-2.5 py-2 sm:py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">All Harnesses</option>
                  <option value="opencode">
                    OpenCode{activeWorkflowHarness === 'opencode' ? ' (Active)' : ''}
                  </option>
                  <option value="github-claude">
                    GitHub / Claude{activeWorkflowHarness === 'github-claude' ? ' (Active)' : ''}
                  </option>
                </select>
              )}

              <div className="relative w-full sm:w-64">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isMcpTab ? 'Search MCP servers or #tags...' : 'Search files or #tags...'}
                  aria-label="Search library files or tags"
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Active Tag Filter Indicator (shown only after clicking an entry's #tag) */}
          {selectedTag && (
            <div
              data-testid="library-active-tag-filter"
              className="flex items-center gap-2 flex-wrap"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Tag className="w-3 h-3" aria-hidden="true" />
                Filtered by tag:
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono rounded border ${getTagColors(selectedTag).chipActive}`}
              >
                #{selectedTag}
              </span>
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                <X className="w-3 h-3" aria-hidden="true" />
                Clear filter
              </button>
            </div>
          )}
        </div>

        {/* Sub-tab-scoped Upload Dropzone / MCP Info Banner */}
        {isMcpTab ? (
          <div className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-3 flex-wrap">
            <span>
              MCP servers assigned to the active workflow are automatically packaged into local{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">opencode.json</code> (OpenCode) and{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">.vscode/mcp.json</code> (GitHub Copilot) files on download.
            </span>
          </div>
        ) : isSubTab ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`p-5 rounded-lg border border-dashed text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
            }`}
          >
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Drop <code className="font-mono">.md</code> files here to import as{' '}
              <strong className="text-slate-900 dark:text-slate-100">{KIND_DISPLAY[filter]}s</strong> (type inferred automatically)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {filter === 'skill' || filter === 'agent'
                ? 'Frontmatter is validated automatically against OpenCode and GitHub Copilot / Claude Code standards.'
                : 'YAML frontmatter tags, inputs, outputs, and markdown headings are parsed automatically.'}
            </p>
          </div>
        ) : (
          <div className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-3 flex-wrap">
            <span>
              Active workflow targets{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">
                {getWorkflowHarnessLabel(activeWorkflowHarness)}
              </strong>
              . Choose <strong className="font-medium text-slate-900 dark:text-slate-100">Stations</strong>,{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">Agents</strong>,{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">Skills</strong>,{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">Workflows</strong>, or{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">MCP Servers</strong> to manage definitions.
            </span>
          </div>
        )}

        {isMcpTab ? (
          <>
            {/* MCP Mobile Stacked List (< md) */}
            <div className="md:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {filteredMcp.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  No MCP servers match your current filter.
                </div>
              ) : (
                filteredMcp.map((srv) => {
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
                          OpenCode{!evalRes.opencode.configured ? ' —' : evalRes.opencode.warnings.length > 0 ? ` (${evalRes.opencode.warnings.length}w)` : ''}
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
                          GitHub{!evalRes.github.configured ? ' —' : evalRes.github.warnings.length > 0 ? ` (${evalRes.github.warnings.length}w)` : ''}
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
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              Edit
                            </button>
                          )}
                          {onDeleteMcpServer && (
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
                  {filteredMcp.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400 dark:text-slate-500">
                        No MCP servers configured. Click &ldquo;New MCP Server&rdquo; to add one.
                      </td>
                    </tr>
                  ) : (
                    filteredMcp.map((srv) => {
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
                                      onClick={() => setSelectedTag((c) => (c === tag ? null : tag))}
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
                                OpenCode{!evalRes.opencode.configured ? ' —' : evalRes.opencode.warnings.length > 0 ? ` (${evalRes.opencode.warnings.length}w)` : ''}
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
                                GitHub{!evalRes.github.configured ? ' —' : evalRes.github.warnings.length > 0 ? ` (${evalRes.github.warnings.length}w)` : ''}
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
                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                  Edit
                                </button>
                              )}
                              {onDeleteMcpServer && (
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
        ) : (
          <>
        {/* Mobile Stacked List (< md) */}
        <div className="md:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              No definitions match your current filter.
            </div>
          ) : (
            filtered.map((def) => (
              <div key={def.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{def.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {def.description}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                    {KIND_DISPLAY[def.kind]}
                  </span>
                </div>

                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getExportFolder(def.kind)}/{def.filename}
                </div>

                {def.tags && def.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {def.tags.map((tag) => {
                      const palette = getTagColors(tag);
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag((c) => (c === tag ? null : tag))}
                          className={`px-1.5 py-0.5 font-mono text-[10.5px] rounded border transition-colors ${
                            active ? palette.inlineActive : palette.inline
                          }`}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                  </div>
                )}

                {(def.kind === 'skill' || def.kind === 'agent') && (
                  <div className="pt-0.5">{renderValidationSummary(def)}</div>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onEditDefinition(def)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDefinition(def.id)}
                    aria-label={`Delete ${def.name}`}
                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* High-density table (md+) */}
        <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Name, Description & Tags</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Frontmatter Spec</th>
                <th className="py-2.5 px-4">Export Path</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    No definitions match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((def) => (
                  <tr key={def.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{def.name}</div>
                      <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">{def.description}</div>
                      {def.tags && def.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {def.tags.map((tag) => {
                            const palette = getTagColors(tag);
                            const active = selectedTag === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setSelectedTag((c) => (c === tag ? null : tag))}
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
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300 font-medium">
                      {KIND_DISPLAY[def.kind]}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderValidationSummary(def)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {getExportFolder(def.kind)}/{def.filename}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onEditDefinition(def)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDefinition(def.id)}
                          aria-label={`Delete ${def.name}`}
                          className="inline-flex items-center p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
          </>
        )}
      </div>
    </main>
  );
}
