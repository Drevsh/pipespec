import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  Lock,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import { MAX_BINARY_FILE_LABEL } from '../utils/binaryFiles';
import { getExportFolder } from '../utils/markdownParser';
import {
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from '../utils/frontmatterValidator';
import { summarizeMcpServerTarget } from '../utils/mcpConfig';
import { getTagColors } from '../utils/tagColors';
import { hasNativeFileDrag } from '../utils/droppedBinaryFiles';
import { getSkillAttachedFiles } from '../utils/skillAttachments';
import { BinaryFilesSection } from '../features/library/BinaryFilesSection';
import { McpServersSection } from '../features/library/McpServersSection';

interface LibraryManagerViewProps {
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
  activeWorkflowHarness: WorkflowHarness;
  initialFilter?: 'all' | DefinitionKind | 'mcp' | 'files';
  canContribute?: boolean;
  canEditDefinition?: (defId: string) => boolean;
  canDeleteDefinition?: (defId: string) => boolean;
  canEditMcpServer?: (serverId: string) => boolean;
  canDeleteMcpServer?: (serverId: string) => boolean;
  canEditBinaryFile?: (fileId: string) => boolean;
  canDeleteBinaryFile?: (fileId: string) => boolean;
  onRequestSignIn?: () => void;
  skillUploadError?: string | null;
  onDismissSkillUploadError?: () => void;
  onUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => void;
  onCreateNew: (kind: DefinitionKind) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onDeleteDefinition: (defId: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onDeleteMcpServer?: (serverId: string) => void;
  onUploadBinaryFile?: (initialFile?: File) => void;
  onDropBinaryFiles?: (files: File[]) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onDeleteBinaryFile?: (file: BinaryFileAsset) => void;
}

const KIND_DISPLAY: Record<DefinitionKind, string> = {
  station: 'Station',
  agent: 'AI Agent',
  skill: 'Skill',
  workflow: 'Workflow Policy',
};

function PolicyStatus({ mandatory }: { mandatory?: boolean }) {
  return (
    <span className={`inline-flex rounded px-2 py-0.5 text-[11px] font-medium ${
      mandatory
        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
    }`}>
      {mandatory ? 'Mandatory' : 'Optional'}
    </span>
  );
}

export function LibraryManagerView({
  definitions,
  mcpServers = [],
  binaryFiles = [],
  activeWorkflowHarness,
  initialFilter = 'station',
  canContribute = true,
  canEditDefinition,
  canDeleteDefinition,
  canEditMcpServer,
  canDeleteMcpServer,
  canEditBinaryFile,
  canDeleteBinaryFile,
  onRequestSignIn,
  skillUploadError,
  onDismissSkillUploadError,
  onUploadFiles,
  onCreateNew,
  onEditDefinition,
  onDeleteDefinition,
  onCreateMcpServer,
  onEditMcpServer,
  onDeleteMcpServer,
  onUploadBinaryFile,
  onDropBinaryFiles,
  onEditBinaryFile,
  onDeleteBinaryFile,
}: LibraryManagerViewProps) {
  const [filter, setFilter] = useState<'all' | DefinitionKind | 'mcp' | 'files'>(initialFilter);
  const [harnessFilter, setHarnessFilter] = useState<'all' | WorkflowHarness>('all');
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isMcpTab = filter === 'mcp';
  const isFilesTab = filter === 'files';
  const isSubTab = filter !== 'all' && filter !== 'mcp' && filter !== 'files';

  const filtered = useMemo(() => {
    if (isMcpTab || isFilesTab) return [];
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
  }, [definitions, filter, isMcpTab, isFilesTab, harnessFilter, query, selectedTag]);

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

  const filteredBinaryFiles = useMemo(() => {
    const rawQ = query.trim().toLowerCase();
    const cleanTagQ = rawQ.replace(/^#+/, '');
    return binaryFiles.filter((file) => {
      if (selectedTag && !(file.tags || []).includes(selectedTag)) return false;
      if (!rawQ) return true;
      const matchesTag = (file.tags || []).some((t) => t.toLowerCase().includes(cleanTagQ));
      if (rawQ.startsWith('#')) return matchesTag;
      return (
        file.name.toLowerCase().includes(rawQ) ||
        file.filename.toLowerCase().includes(rawQ) ||
        (file.description || '').toLowerCase().includes(rawQ) ||
        (file.mimeType || '').toLowerCase().includes(rawQ) ||
        matchesTag
      );
    });
  }, [binaryFiles, query, selectedTag]);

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
    if (isFilesTab) return;
    e.preventDefault();
    setDragActive(false);
    if (!canContribute && filter !== 'skill') return;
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
    <main
      className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950"
      onDragOver={(e) => {
        if (isFilesTab && hasNativeFileDrag(e.dataTransfer)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragActive(false);
      }}
      onDrop={(e) => {
        if (isFilesTab && hasNativeFileDrag(e.dataTransfer)) {
          e.preventDefault();
          setDragActive(false);
          onDropBinaryFiles?.(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Markdown Library
            </h1>
            {isMcpTab && (
              <span
                title="MCP servers assigned to the active workflow are automatically packaged into local opencode.json (OpenCode) and .vscode/mcp.json (GitHub Copilot) files on download."
                aria-label="MCP servers assigned to the active workflow are automatically packaged into local opencode.json and .vscode/mcp.json files on download."
                className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
            {isFilesTab && (
              <span
                title={`Upload any binary or data file (up to ${MAX_BINARY_FILE_LABEL}). Attached files are listed in WORKFLOW.md with their optional descriptions and bundled under files/ in exported .zip archives.`}
                aria-label={`Upload any file up to ${MAX_BINARY_FILE_LABEL}. Attached files are listed in WORKFLOW.md and bundled in exported archives.`}
                className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
          </div>
          {isFilesTab && onUploadBinaryFile ? (
            <button
              type="button"
              data-testid="library-upload-binary-file-btn"
              onClick={() => onUploadBinaryFile()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                canContribute
                  ? 'text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                  : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {canContribute ? (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {canContribute ? `Upload File (Max ${MAX_BINARY_FILE_LABEL})` : 'Sign in to Upload File'}
            </button>
          ) : isMcpTab && onCreateMcpServer ? (
            <button
              type="button"
              data-testid="library-new-mcp-button"
              onClick={canContribute ? onCreateMcpServer : onRequestSignIn || onCreateMcpServer}
              title={
                canContribute
                  ? 'Add a new MCP server configuration'
                  : 'Sign in as admin to add new MCP servers'
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                canContribute
                  ? 'text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                  : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {canContribute ? (
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {canContribute ? 'New MCP Server' : 'Sign in to Add MCP'}
            </button>
          ) : isSubTab ? (
              <div className="flex items-center gap-2">
                {canContribute ? (
                  <>
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      {filter === 'skill' ? 'Upload Skill / .zip' : `Upload ${KIND_DISPLAY[filter]} .md`}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateNew(filter)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      New {KIND_DISPLAY[filter]}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="library-signin-to-upload-btn"
                    onClick={onRequestSignIn || (() => onCreateNew(filter))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign in to Upload {KIND_DISPLAY[filter]}
                  </button>
                )}
              </div>
          ) : (
            <div className="flex items-center gap-2">
              {canContribute ? (
                <button
                  type="button"
                  data-testid="library-new-definition-btn"
                  onClick={() => onCreateNew('station')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New Definition
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="library-signin-to-add-btn"
                  onClick={onRequestSignIn || (() => onCreateNew('station'))}
                  title="Sign in as admin to upload or create shared library definitions"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign in to Add
                </button>
              )}
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={filter === 'skill' ? undefined : '.md,.markdown,.txt'}
            multiple
            data-testid="library-upload-input"
            aria-label={
              filter === 'skill'
                ? 'Upload skill files (.md, .zip, or .md with companion files)'
                : 'Upload markdown files to library'
            }
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length && isSubTab && (canContribute || filter === 'skill')) {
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
              {(['station', 'agent', 'skill', 'workflow', 'mcp', 'files', 'all'] as const).map((tab) => (
                <button
                  key={tab}
                  role="tab"
                  data-testid={`library-tab-${tab}`}
                  aria-selected={filter === tab}
                  type="button"
                  title={
                    tab === 'mcp'
                      ? 'MCP servers assigned to the active workflow are automatically packaged into local opencode.json (OpenCode) and .vscode/mcp.json (GitHub Copilot) files on download.'
                      : tab === 'files'
                        ? `Binary and arbitrary files (up to ${MAX_BINARY_FILE_LABEL}) that can be assigned to workflows or stations and bundled in exports.`
                        : undefined
                  }
                  onClick={() => {
                    setFilter(tab);
                    setSelectedTag(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'mcp' || tab === 'files' ? '' : 'capitalize'
                  } ${
                    filter === tab
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab === 'all'
                    ? 'All Markdown'
                    : tab === 'workflow'
                      ? 'Policies'
                      : tab === 'mcp'
                        ? `MCP (${mcpServers.length})`
                        : tab === 'files'
                          ? `Files (${binaryFiles.length})`
                          : `${tab}s`}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {(filter === 'all' || filter === 'agent' || filter === 'skill') && (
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
                  placeholder={
                    isMcpTab
                      ? 'Search MCP servers or #tags...'
                      : isFilesTab
                        ? 'Search uploaded files or #tags...'
                        : 'Search files or #tags...'
                  }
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

        {/* Inline Skill Upload Error Banner */}
        {skillUploadError && (filter === 'skill' || filter === 'all') && (
          <div
            role="alert"
            data-testid="library-skill-upload-error"
            className="px-3.5 py-2.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-start justify-between gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <span className="inline-flex items-start gap-2 min-w-0">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <span className="font-medium leading-snug">{skillUploadError}</span>
            </span>
            {onDismissSkillUploadError && (
              <button
                type="button"
                onClick={onDismissSkillUploadError}
                aria-label="Dismiss skill upload error"
                className="p-0.5 text-red-500 hover:text-red-800 dark:text-red-400 dark:hover:text-red-200 rounded shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Sub-tab-scoped Upload Dropzone */}
        {(isSubTab && (canContribute || filter === 'skill')) || isFilesTab ? (
          <div
            data-testid={
              isFilesTab
                ? 'library-files-dropzone'
                : filter === 'skill'
                  ? 'library-skills-dropzone'
                  : undefined
            }
            onDragOver={(e) => {
              if (isFilesTab) return;
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => { if (!isFilesTab) setDragActive(false); }}
            onDrop={handleDrop}
            onClick={isFilesTab ? () => onUploadBinaryFile?.() : undefined}
            className={`p-4 rounded-lg border border-dashed text-center transition-colors ${
              isFilesTab ? 'cursor-pointer' : ''
            } ${
              dragActive
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            {isFilesTab ? (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Drop binary or data files anywhere on this page (up to{' '}
                <strong className="text-slate-900 dark:text-slate-100">{MAX_BINARY_FILE_LABEL}</strong>) or
                click to upload. Dropped files are uploaded to the public library; add descriptions later.
              </p>
            ) : filter === 'station' ? (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Drop <code className="font-mono">.md</code> station files — missing frontmatter can be edited before saving.
              </p>
            ) : filter === 'skill' ? (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Drop a <code className="font-mono">.zip</code> skill archive (containing{' '}
                <code className="font-mono">SKILL.md</code>), a single{' '}
                <code className="font-mono">.md</code> skill with companion files, or standalone{' '}
                <code className="font-mono">.md</code> skill files.
              </p>
            ) : (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Drop <code className="font-mono">.md</code> files here to upload as{' '}
                <strong className="text-slate-900 dark:text-slate-100">{KIND_DISPLAY[filter as DefinitionKind]}s</strong>
              </p>
            )}
          </div>
        ) : null}

        {isFilesTab ? (
          <BinaryFilesSection
            files={filteredBinaryFiles}
            selectedTag={selectedTag}
            canEditBinaryFile={canEditBinaryFile}
            canDeleteBinaryFile={canDeleteBinaryFile}
            onToggleTag={(tag) => setSelectedTag((c) => (c === tag ? null : tag))}
            onEditBinaryFile={onEditBinaryFile}
            onDeleteBinaryFile={onDeleteBinaryFile}
          />
        ) : isMcpTab ? (
          <McpServersSection
            servers={filteredMcp}
            selectedTag={selectedTag}
            canEditMcpServer={canEditMcpServer}
            canDeleteMcpServer={canDeleteMcpServer}
            onToggleTag={(tag) => setSelectedTag((c) => (c === tag ? null : tag))}
            onEditMcpServer={onEditMcpServer}
            onDeleteMcpServer={onDeleteMcpServer}
          />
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

                <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getExportFolder(def.kind)}/{def.filename}
                  {def.kind === 'skill' && getSkillAttachedFiles(def).length > 0 && (
                    <span>
                      {' '}· {getSkillAttachedFiles(def).length}{' '}
                      {getSkillAttachedFiles(def).length === 1 ? 'file' : 'files'}
                    </span>
                  )}
                </div>

                {def.kind === 'workflow' && <PolicyStatus mandatory={def.mandatory} />}

                {def.tags && def.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {def.tags.map((tag) => {
                      const palette = getTagColors(tag);
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          title={active ? `Clear #${tag} filter` : `Filter library by #${tag}`}
                          onClick={() => setSelectedTag((c) => (c === tag ? null : tag))}
                          className={`px-1.5 py-0.5 font-mono text-[10.5px] rounded border transition-colors cursor-pointer ${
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
                    {!canEditDefinition || canEditDefinition(def.id) ? (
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
                  {(!canDeleteDefinition || canDeleteDefinition(def.id)) && (
                    <button
                      type="button"
                      onClick={() => onDeleteDefinition(def.id)}
                      aria-label={`Delete ${def.name}`}
                      className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* High-density table (md+) */}
        {(() => {
          const showTypeColumn = filter === 'all';
          const showSpecColumn = filter !== 'station';
          const columnCount = 3 + (showTypeColumn ? 1 : 0) + (showSpecColumn ? 1 : 0);
          const specHeader =
            filter === 'workflow'
              ? 'Requirement'
              : filter === 'all'
                ? 'Details'
                : 'Frontmatter Spec';

          return (
            <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              <table className="w-full table-fixed text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Name, Description &amp; Tags</th>
                    {showTypeColumn && <th className="w-28 py-2.5 px-4">Type</th>}
                    {showSpecColumn && <th className="w-40 py-2.5 px-4">{specHeader}</th>}
                    <th className="w-1/4 py-2.5 px-4">Export Path</th>
                    <th className="w-32 py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount} className="py-10 text-center text-slate-400 dark:text-slate-500">
                        No definitions match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((def) => (
                      <tr key={def.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">{def.name}</div>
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
                                    aria-pressed={active}
                                    title={active ? `Clear #${tag} filter` : `Filter library by #${tag}`}
                                    onClick={() => setSelectedTag((c) => (c === tag ? null : tag))}
                                    className={`max-w-full break-words text-left px-1.5 py-px font-mono text-[10.5px] rounded border transition-colors cursor-pointer ${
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
                        {showTypeColumn && (
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-medium">
                            {KIND_DISPLAY[def.kind]}
                          </td>
                        )}
                        {showSpecColumn && (
                          <td className="py-3 px-4">
                            {def.kind === 'workflow' ? (
                              <PolicyStatus mandatory={def.mandatory} />
                            ) : def.kind === 'station' ? (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Station template
                              </span>
                            ) : (
                              renderValidationSummary(def)
                            )}
                          </td>
                        )}
                        <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400 break-all">
                          {getExportFolder(def.kind)}/{def.filename}
                          {def.kind === 'skill' && getSkillAttachedFiles(def).length > 0 && (
                            <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                              {getSkillAttachedFiles(def).length}{' '}
                              {getSkillAttachedFiles(def).length === 1
                                ? 'attached file'
                                : 'attached files'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onEditDefinition(def)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                            >
                              {!canEditDefinition || canEditDefinition(def.id) ? (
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
                            {(!canDeleteDefinition || canDeleteDefinition(def.id)) && (
                              <button
                                type="button"
                                onClick={() => onDeleteDefinition(def.id)}
                                aria-label={`Delete ${def.name}`}
                                className="inline-flex items-center p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          );
        })()}
          </>
        )}
      </div>
    </main>
  );
}
