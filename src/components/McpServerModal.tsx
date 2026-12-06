import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Code2,
  Eraser,
  Server,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { McpServerConfig, WorkflowHarness } from '../types/pipeline';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  convertGithubJsonToOpenCodeJson,
  convertOpenCodeJsonToGithubJson,
  evaluateMcpServer,
  formatMcpJsonString,
  generateCopilotMcpJson,
  generateOpenCodeMcpJson,
  MCP_SERVER_TEMPLATES,
  normalizeMcpServer,
  sanitizeMcpServerKey,
  validateMcpServer,
  type McpConfigTarget,
} from '../utils/mcpConfig';

interface McpServerModalProps {
  initialServer: McpServerConfig | null;
  initialTab?: McpConfigTarget;
  activeWorkflowHarness: WorkflowHarness;
  existingServers: McpServerConfig[];
  initiallyAssignedToWorkflow: boolean;
  readOnly?: boolean;
  readOnlyReason?: string;
  onSave: (server: McpServerConfig, isNew: boolean, assignToWorkflow: boolean) => void;
  onDelete?: (serverId: string) => void;
  onClose: () => void;
}

const OPENCODE_PLACEHOLDER = `{
  "type": "local",
  "command": ["npx", "-y", "@modelcontextprotocol/server-filesystem", "."],
  "environment": {
    "API_KEY": "{env:MY_API_KEY}"
  }
}`;

const GITHUB_PLACEHOLDER = `{
  "type": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "."],
  "env": {
    "API_KEY": "\${input:myApiKey}"
  }
}`;

export function McpServerModal({
  initialServer,
  initialTab,
  activeWorkflowHarness,
  existingServers,
  initiallyAssignedToWorkflow,
  readOnly = false,
  readOnlyReason,
  onSave,
  onDelete,
  onClose,
}: McpServerModalProps) {
  const isNew = !initialServer;
  const isReadOnly = !isNew && readOnly;
  const normalizedInitial = useMemo(
    () => (initialServer ? normalizeMcpServer(initialServer) : null),
    [initialServer],
  );

  const defaultTab: McpConfigTarget =
    initialTab || (activeWorkflowHarness === 'github-claude' ? 'github' : 'opencode');

  const [name, setName] = useState(normalizedInitial?.name || '');
  const [key, setKey] = useState(normalizedInitial?.key || '');
  const [keyTouched, setKeyTouched] = useState(Boolean(normalizedInitial));
  const [description, setDescription] = useState(normalizedInitial?.description || '');
  const [opencodeJson, setOpencodeJson] = useState(normalizedInitial?.opencodeJson || '');
  const [githubJson, setGithubJson] = useState(normalizedInitial?.githubJson || '');
  const [tagsText, setTagsText] = useState((normalizedInitial?.tags || []).join(', '));
  const [assignToWorkflow, setAssignToWorkflow] = useState(
    isNew ? true : initiallyAssignedToWorkflow,
  );
  const [activeTab, setActiveTab] = useState<McpConfigTarget>(defaultTab);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const draftServer = useMemo<McpServerConfig>(() => {
    const cleanTags = tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#+/, ''))
      .filter(Boolean);

    return {
      id:
        normalizedInitial?.id ||
        `mcp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      key: sanitizeMcpServerKey(key || name),
      name: name.trim(),
      description: description.trim(),
      opencodeJson: opencodeJson.trim() ? opencodeJson : undefined,
      githubJson: githubJson.trim() ? githubJson : undefined,
      tags: cleanTags.length > 0 ? Array.from(new Set(cleanTags)) : undefined,
    };
  }, [normalizedInitial?.id, key, name, description, opencodeJson, githubJson, tagsText]);

  const existingOtherKeys = useMemo(
    () =>
      existingServers
        .filter((s) => s.id !== normalizedInitial?.id)
        .map((s) => s.key),
    [existingServers, normalizedInitial?.id],
  );

  const evaluation = useMemo(() => evaluateMcpServer(draftServer), [draftServer]);
  const workflowCompat = useMemo(
    () => checkMcpServerHarnessCompatibility(draftServer, activeWorkflowHarness),
    [draftServer, activeWorkflowHarness],
  );
  const validationErrors = useMemo(
    () => validateMcpServer(draftServer, existingOtherKeys),
    [draftServer, existingOtherKeys],
  );

  const activeJsonValue = activeTab === 'opencode' ? opencodeJson : githubJson;
  const setActiveJsonValue = activeTab === 'opencode' ? setOpencodeJson : setGithubJson;
  const activeValidation = activeTab === 'opencode' ? evaluation.opencode : evaluation.github;
  const otherTab: McpConfigTarget = activeTab === 'opencode' ? 'github' : 'opencode';
  const canConvertFromOther =
    !activeJsonValue.trim() &&
    (otherTab === 'opencode' ? evaluation.supportsOpenCode : evaluation.supportsGithub);

  const liveFullFilePreview = useMemo(() => {
    const sample = {
      ...draftServer,
      key: draftServer.key || 'my-mcp-server',
      name: draftServer.name || 'My MCP Server',
    };
    return activeTab === 'opencode'
      ? generateOpenCodeMcpJson([sample])
      : generateCopilotMcpJson([sample]);
  }, [draftServer, activeTab]);

  const applyTemplate = (templateId: string) => {
    const tpl = MCP_SERVER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const cfg = tpl.config;
    setName(cfg.name);
    let candidateKey = cfg.key;
    let suffix = 2;
    while (existingOtherKeys.some((k) => k.toLowerCase() === candidateKey.toLowerCase())) {
      candidateKey = `${cfg.key}-${suffix}`;
      suffix += 1;
    }
    setKey(candidateKey);
    setKeyTouched(true);
    setDescription(cfg.description);
    setOpencodeJson(cfg.opencodeJson || '');
    setGithubJson(cfg.githubJson || '');
    setTagsText((cfg.tags || []).join(', '));
  };

  const handleFormatActiveJson = () => {
    const res = formatMcpJsonString(activeJsonValue);
    if (res.formatted !== undefined) {
      setActiveJsonValue(res.formatted);
    }
  };

  const handleConvertFromOtherTab = () => {
    if (activeTab === 'github') {
      const converted = convertOpenCodeJsonToGithubJson(opencodeJson);
      if (converted) setGithubJson(converted);
    } else {
      const converted = convertGithubJsonToOpenCodeJson(githubJson);
      if (converted) setOpencodeJson(converted);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setSubmitted(true);
    if (validationErrors.length > 0) return;
    onSave(draftServer, isNew, assignToWorkflow);
  };

  const activeHarnessLabel = getWorkflowHarnessLabel(activeWorkflowHarness);
  const displayKey = draftServer.key || 'my-server';

  const renderTabBadge = (target: McpConfigTarget) => {
    const res = target === 'opencode' ? evaluation.opencode : evaluation.github;
    if (!res.configured) {
      return (
        <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
          Not set
        </span>
      );
    }
    if (res.parseError) {
      return (
        <span
          data-testid={`mcp-tab-${target}-warning`}
          className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-red-600 dark:text-red-400"
        >
          <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          Invalid JSON
        </span>
      );
    }
    if (res.warnings.length > 0) {
      return (
        <span
          data-testid={`mcp-tab-${target}-warning`}
          className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-amber-700 dark:text-amber-400"
        >
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
          {res.warnings.length} {res.warnings.length === 1 ? 'warning' : 'warnings'}
        </span>
      );
    }
    return (
      <span
        data-testid={`mcp-tab-${target}-valid`}
        className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
      >
        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        Valid
      </span>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mcp-modal-title"
      data-testid="mcp-server-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 flex items-center justify-center shrink-0">
              <Server className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="mcp-modal-title"
                className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {isNew
                  ? 'Add MCP Server'
                  : isReadOnly
                    ? `MCP Server: ${normalizedInitial?.name}`
                    : `Edit MCP Server: ${normalizedInitial?.name}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isReadOnly ? 'Inspect' : 'Paste'} raw JSON definitions inserted directly into{' '}
                <code className="font-mono text-[11px]">opencode.json</code> and/or{' '}
                <code className="font-mono text-[11px]">.vscode/mcp.json</code>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCP server dialog"
            className="inline-flex items-center justify-center w-9 h-9 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {isReadOnly && (
            <div
              data-testid="mcp-readonly-banner"
              className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              {readOnlyReason ||
                'Read-only preview. Sign in with Google to add new MCP servers or edit servers you contributed.'}
            </div>
          )}

          {/* Quick-fill starter templates */}
          {isNew && (
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Quick-fill JSON starter template
              </span>
              <div className="flex flex-wrap gap-1.5">
                {MCP_SERVER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/40 rounded-md transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Name & Key */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="mcp-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Display Name
              </label>
              <input
                id="mcp-name-input"
                data-testid="mcp-name-input"
                type="text"
                readOnly={isReadOnly}
                value={name}
                onChange={(e) => {
                  if (isReadOnly) return;
                  const val = e.target.value;
                  setName(val);
                  if (!keyTouched) {
                    setKey(sanitizeMcpServerKey(val));
                  }
                }}
                placeholder="e.g. Linear Issues"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
              />
            </div>

            <div>
              <label
                htmlFor="mcp-key-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Config Server Key
              </label>
              <input
                id="mcp-key-input"
                data-testid="mcp-key-input"
                type="text"
                readOnly={isReadOnly}
                value={key}
                onChange={(e) => {
                  if (isReadOnly) return;
                  setKeyTouched(true);
                  setKey(e.target.value);
                }}
                placeholder="e.g. linear"
                className="w-full px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="mcp-desc-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Description (optional)
            </label>
            <input
              id="mcp-desc-input"
              type="text"
              readOnly={isReadOnly}
              value={description}
              onChange={(e) => {
                if (!isReadOnly) setDescription(e.target.value);
              }}
              placeholder="What tools or resources this MCP server exposes to the workflow..."
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
            />
          </div>

          {/* Harness JSON Configuration Tabs */}
          <div className="space-y-2.5">
            <div
              role="tablist"
              aria-label="MCP configuration target format"
              className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
            >
              <button
                type="button"
                role="tab"
                data-testid="mcp-tab-opencode"
                aria-selected={activeTab === 'opencode'}
                onClick={() => setActiveTab('opencode')}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md text-left transition-colors ${
                  activeTab === 'opencode'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">OpenCode</span>
                  <span className="block font-mono text-[10.5px] text-slate-400 dark:text-slate-500">
                    opencode.json
                  </span>
                </span>
                {renderTabBadge('opencode')}
              </button>

              <button
                type="button"
                role="tab"
                data-testid="mcp-tab-github"
                aria-selected={activeTab === 'github'}
                onClick={() => setActiveTab('github')}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md text-left transition-colors ${
                  activeTab === 'github'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">GitHub Copilot</span>
                  <span className="block font-mono text-[10.5px] text-slate-400 dark:text-slate-500">
                    .vscode/mcp.json
                  </span>
                </span>
                {renderTabBadge('github')}
              </button>
            </div>

            {/* Active Tab JSON Editor */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="mcp-json-editor"
                  className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate"
                >
                  {activeTab === 'opencode'
                    ? `mcp.servers["${displayKey}"]`
                    : `servers["${displayKey}"]`}
                </label>

                {!isReadOnly && (
                  <div className="flex items-center gap-1.5">
                    {canConvertFromOther && (
                      <button
                        type="button"
                        data-testid="mcp-convert-json-button"
                        onClick={handleConvertFromOtherTab}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-950 rounded transition-colors"
                      >
                        <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                        {activeTab === 'github' ? 'Convert from OpenCode' : 'Convert from GitHub'}
                      </button>
                    )}
                    {activeJsonValue.trim() && (
                      <>
                        <button
                          type="button"
                          onClick={handleFormatActiveJson}
                          disabled={Boolean(activeValidation.parseError)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 rounded transition-colors"
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          Format
                        </button>
                        <button
                          type="button"
                          data-testid="mcp-clear-json-button"
                          onClick={() => setActiveJsonValue('')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded transition-colors"
                        >
                          <Eraser className="w-3 h-3" aria-hidden="true" />
                          Clear
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <textarea
                id="mcp-json-editor"
                data-testid="mcp-json-editor"
                rows={9}
                readOnly={isReadOnly}
                spellCheck={false}
                value={activeJsonValue}
                onChange={(e) => {
                  if (!isReadOnly) setActiveJsonValue(e.target.value);
                }}
                placeholder={activeTab === 'opencode' ? OPENCODE_PLACEHOLDER : GITHUB_PLACEHOLDER}
                className="w-full p-3 font-mono text-xs leading-relaxed bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/80 dark:placeholder:text-slate-600 focus:outline-none resize-y"
              />

              {/* Live Per-Tab Schema Feedback */}
              <div
                data-testid="mcp-schema-feedback"
                className={`px-3 py-2 border-t text-xs ${
                  !activeValidation.configured
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400'
                    : activeValidation.parseError
                      ? 'border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                      : activeValidation.warnings.length > 0
                        ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                        : 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {!activeValidation.configured ? (
                  <p className="text-[11.5px]">
                    Not configured for {activeTab === 'opencode' ? 'OpenCode' : 'GitHub Copilot'}. Leave empty if this server only targets{' '}
                    {activeTab === 'opencode' ? 'GitHub Copilot' : 'OpenCode'} workflows.
                  </p>
                ) : activeValidation.parseError ? (
                  <div className="flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="font-mono text-[11px]">{activeValidation.parseError}</span>
                  </div>
                ) : activeValidation.warnings.length > 0 ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-[11.5px]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {activeTab === 'opencode' ? 'OpenCode' : 'GitHub Copilot'} schema{' '}
                        {activeValidation.warnings.length === 1 ? 'warning' : 'warnings'}
                      </span>
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                      {activeValidation.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                    <p className="text-[10.5px] opacity-80 pt-0.5">
                      Valid JSON is still exported verbatim so you can keep custom or experimental properties.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[11.5px] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Conforms to{' '}
                      {activeTab === 'opencode'
                        ? 'OpenCode (opencode.json)'
                        : 'GitHub Copilot (.vscode/mcp.json)'}{' '}
                      MCP schema.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Tags & Workflow Assignment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label
                htmlFor="mcp-tags-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tags (comma-separated)
              </label>
              <input
                id="mcp-tags-input"
                type="text"
                readOnly={isReadOnly}
                value={tagsText}
                onChange={(e) => {
                  if (!isReadOnly) setTagsText(e.target.value);
                }}
                placeholder="e.g. git, remote, docs"
                className="w-full px-3 py-1.5 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 read-only:bg-slate-50 dark:read-only:bg-slate-900/60"
              />
            </div>

            {!isReadOnly && (
              <div className="pt-0.5 sm:pt-5 space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="mcp-assign-workflow-checkbox"
                    checked={assignToWorkflow}
                    onChange={(e) => setAssignToWorkflow(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Assign to active workflow ({activeHarnessLabel})</span>
                </label>
              </div>
            )}
          </div>

          {/* Active Workflow Harness Mismatch Warning */}
          {assignToWorkflow &&
            (evaluation.supportsOpenCode || evaluation.supportsGithub) &&
            !workflowCompat.supported && (
              <div
                role="alert"
                data-testid="mcp-workflow-mismatch-warning"
                className="p-3 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/35 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Does not support the active {activeHarnessLabel} workflow
                  </p>
                  <p className="text-[11.5px] opacity-90">
                    This server has no{' '}
                    {activeWorkflowHarness === 'opencode'
                      ? 'OpenCode (opencode.json)'
                      : 'GitHub Copilot (.vscode/mcp.json)'}{' '}
                    JSON configuration. Add one in the{' '}
                    {activeWorkflowHarness === 'opencode' ? 'OpenCode' : 'GitHub Copilot'} tab or uncheck workflow assignment to avoid export warnings.
                  </p>
                </div>
              </div>
            )}

          {/* Collapsible Full Exported Config Preview */}
          {(activeTab === 'opencode' ? evaluation.supportsOpenCode : evaluation.supportsGithub) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowFullPreview((p) => !p)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  Preview inside{' '}
                  <code className="font-mono text-[11px]">
                    {activeTab === 'opencode' ? 'opencode.json' : '.vscode/mcp.json'}
                  </code>
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {showFullPreview ? 'Hide' : 'Show'}
                </span>
              </button>
              {showFullPreview && (
                <pre
                  data-testid="mcp-live-preview"
                  className="p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800 overflow-x-auto max-h-48"
                >
                  {liveFullFilePreview}
                </pre>
              )}
            </div>
          )}

          {/* Blocking Form Validation Errors */}
          {submitted && validationErrors.length > 0 && (
            <div
              role="alert"
              className="p-3 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 space-y-1"
            >
              {validationErrors.map((err, i) => (
                <p
                  key={i}
                  className="text-xs text-red-700 dark:text-red-300 flex items-start gap-1.5"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{err}</span>
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            {!isNew && !isReadOnly && onDelete && normalizedInitial && (
              <button
                type="button"
                onClick={() => onDelete(normalizedInitial.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors"
            >
              {isReadOnly ? 'Close' : 'Cancel'}
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                data-testid="save-mcp-server-button"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
              >
                {isNew ? 'Add MCP Server' : 'Save Changes'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
