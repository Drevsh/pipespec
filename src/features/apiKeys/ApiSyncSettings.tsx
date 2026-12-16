import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, Copy, KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../../state/AuthContext';
import {
  type ApiKeyScope,
  type ApiKeySummary,
  createApiKeyInApi,
  listApiKeysFromApi,
  revokeApiKeyInApi,
} from '../../utils/apiKeyClient';
import {
  fetchSyncManifestFromApi,
  type SyncManifestSnapshot,
} from '../../utils/catalogApiClient';
import { WorkspaceCliDownloadPanel } from '../../components/WorkspaceCliDownloadPanel';

interface ApiSyncSettingsProps {
  canContribute: boolean;
  onRequestSignIn: () => void;
}

type SnippetKey = 'poll' | 'changes' | 'bundle' | 'upsert';
type ApiSyncSubTab = 'cli' | 'keys' | 'api';

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getKeyStatus(key: ApiKeySummary): { label: string; className: string } {
  if (key.revokedAt) {
    return {
      label: 'Revoked',
      className: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
    };
  }
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now()) {
    return {
      label: 'Expired',
      className: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
    };
  }
  return {
    label: 'Active',
    className: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  };
}

export function ApiSyncSettings({ canContribute, onRequestSignIn }: ApiSyncSettingsProps) {
  const { user } = useAuth();

  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [keysError, setKeysError] = useState<string | null>(null);

  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyPermission, setNewKeyPermission] = useState<'read' | 'write'>('read');
  const [expiresInDays, setExpiresInDays] = useState<string>('90');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<{
    name: string;
    secret: string;
  } | null>(null);

  const [manifest, setManifest] = useState<SyncManifestSnapshot | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<ApiSyncSubTab>('cli');
  const [activeSnippet, setActiveSnippet] = useState<SnippetKey>('poll');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const apiBaseUrl = `${apiOrigin}/api/v1`;

  const loadManifest = useCallback(async () => {
    setManifestLoading(true);
    setManifestError(null);
    try {
      const next = await fetchSyncManifestFromApi();
      setManifest(next);
    } catch (caught) {
      setManifestError(
        caught instanceof Error ? caught.message : 'Could not load sync manifest.',
      );
    } finally {
      setManifestLoading(false);
    }
  }, []);

  const loadKeys = useCallback(async () => {
    if (!user || !canContribute) {
      setKeys([]);
      return;
    }
    setKeysLoading(true);
    setKeysError(null);
    try {
      const idToken = await user.getAccessToken();
      const loaded = await listApiKeysFromApi(idToken);
      setKeys(loaded);
    } catch (caught) {
      setKeysError(caught instanceof Error ? caught.message : 'Could not load API keys.');
    } finally {
      setKeysLoading(false);
    }
  }, [user, canContribute]);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCreateKey = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !canContribute) {
      setKeysError('Sign in as admin to create an API key.');
      return;
    }
    const trimmedName = newKeyName.trim();
    if (!trimmedName) {
      setKeysError('Enter a descriptive name for the API key.');
      return;
    }

    setCreating(true);
    setKeysError(null);
    setNewlyCreatedSecret(null);
    try {
      const idToken = await user.getAccessToken();
      const scopes: ApiKeyScope[] =
        newKeyPermission === 'write'
          ? ['read:catalog', 'write:catalog']
          : ['read:catalog'];
      const parsedDays = expiresInDays === 'never' ? null : Number(expiresInDays);
      const created = await createApiKeyInApi({
        name: trimmedName,
        scopes,
        expiresInDays: parsedDays,
        idToken,
      });
      setKeys((prev) => [created.apiKey, ...prev]);
      setNewlyCreatedSecret({ name: created.apiKey.name, secret: created.secret });
      setNewKeyName('');
    } catch (caught) {
      setKeysError(caught instanceof Error ? caught.message : 'Could not create API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (key: ApiKeySummary) => {
    if (!user || !canContribute) return;
    setRevokingId(key.id);
    setKeysError(null);
    try {
      const idToken = await user.getAccessToken();
      const updated = await revokeApiKeyInApi(key.id, idToken);
      setKeys((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (caught) {
      setKeysError(caught instanceof Error ? caught.message : 'Could not revoke API key.');
    } finally {
      setRevokingId(null);
    }
  };

  const snippets = useMemo<Record<SnippetKey, { label: string; description: string; command: string }>>(
    () => ({
      poll: {
        label: 'Poll manifest (ETag)',
        description:
          'Cheaply check whether any definition, workflow, collection, MCP server, or binary file has changed. Returns 304 Not Modified when unchanged.',
        command: `curl -i "${apiBaseUrl}/sync/manifest" \\\n  -H "Authorization: Bearer $PIPESPEC_API_KEY" \\\n  -H 'If-None-Match: ${manifest?.etag ?? '"v1-r0-0000000000000000"'}'`,
      },
      changes: {
        label: 'Incremental changes',
        description:
          'Fetch ordered upsert and delete events since your synchronizer’s last saved revision number.',
        command: `curl -s "${apiBaseUrl}/sync/changes?sinceRevision=${manifest?.revision ?? 0}&limit=200" \\\n  -H "Authorization: Bearer $PIPESPEC_API_KEY"`,
      },
      bundle: {
        label: 'Pull compiled bundle',
        description:
          'Download a ready-to-run harness bundle (WORKFLOW.md, stations, agents, skills, MCP configs, and binary files) as JSON or a ZIP archive.',
        command: `curl -L "${apiBaseUrl}/workflows/<WORKFLOW_ID>/bundle?harness=opencode&format=zip" \\\n  -H "Authorization: Bearer $PIPESPEC_API_KEY" \\\n  -o workflow-bundle.zip`,
      },
      upsert: {
        label: 'Push agent / skill',
        description:
          'Create or update an agent, skill, station, or workflow policy from an external tool or CI pipeline (requires a write:catalog key).',
        command: `curl -X PUT "${apiBaseUrl}/definitions/skill-release-checklist" \\\n  -H "Authorization: Bearer $PIPESPEC_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "kind": "skill",\n    "name": "Release Checklist",\n    "filename": "release-checklist.md",\n    "description": "Pre-release verification steps",\n    "content": "---\\nname: Release Checklist\\n---\\n\\n# Release Checklist\\n"\n  }'`,
      },
    }),
    [apiBaseUrl, manifest?.etag, manifest?.revision],
  );

  const currentSnippet = snippets[activeSnippet];

  const activeKeysCount = keys.filter((key) => !key.revokedAt).length;

  return (
    <div className="space-y-5">
      {/* Segmented sub-navigation so each developer task stays focused */}
      <div
        role="tablist"
        aria-label="API and Sync sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md"
      >
        {(
          [
            { id: 'cli', label: 'CLI Downloader' },
            {
              id: 'keys',
              label: activeKeysCount > 0 ? `API Keys (${activeKeysCount})` : 'API Keys',
            },
            { id: 'api', label: 'Sync & REST API' },
          ] as const
        ).map((tab) => {
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`api-sync-subtab-${tab.id}`}
              aria-selected={active}
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                active
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Section 0: Served CLI Workspace Downloader Scripts */}
      {activeSubTab === 'cli' && <WorkspaceCliDownloadPanel />}

      {/* Section 1: API Keys */}
      {activeSubTab === 'keys' && (
      <section
        aria-labelledby="api-keys-heading"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2
              id="api-keys-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              API keys for external systems & synchronizers
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Create scoped bearer tokens for background synchronizer daemons, CI jobs, or external integrations. Keys are hashed at rest and shown only once when created.
            </p>
          </div>
          {canContribute && (
            <button
              type="button"
              onClick={() => void loadKeys()}
              disabled={keysLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${keysLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {!canContribute ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign in as admin to create and manage API keys. Read-only catalog and sync endpoints remain publicly accessible below.
            </p>
            <button
              type="button"
              onClick={onRequestSignIn}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              Sign in as admin
            </button>
          </div>
        ) : (
          <>
            <form
              onSubmit={(event) => void handleCreateKey(event)}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <div className="md:col-span-5">
                <label
                  htmlFor="api-key-name"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Key name
                </label>
                <input
                  id="api-key-name"
                  type="text"
                  value={newKeyName}
                  onChange={(event) => setNewKeyName(event.target.value)}
                  placeholder="e.g. Prod Synchronizer Service"
                  maxLength={80}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="api-key-scope"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Permissions
                </label>
                <select
                  id="api-key-scope"
                  value={newKeyPermission}
                  onChange={(event) =>
                    setNewKeyPermission(event.target.value === 'write' ? 'write' : 'read')
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option value="read">Read only (read:catalog)</option>
                  <option value="write">Read &amp; write (write:catalog)</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="api-key-expiry"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Expiration
                </label>
                <select
                  id="api-key-expiry"
                  value={expiresInDays}
                  onChange={(event) => setExpiresInDays(event.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="365">1 year</option>
                  <option value="never">No expiry</option>
                </select>
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={creating || !newKeyName.trim()}
                  className="w-full px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create key'}
                </button>
              </div>
            </form>

            {newlyCreatedSecret && (
              <div
                role="status"
                className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2"
              >
                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Copy your new API key for <strong>{newlyCreatedSecret.name}</strong> now. For security, the full secret will not be shown again.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-900 rounded-md text-slate-900 dark:text-slate-100 break-all">
                    {newlyCreatedSecret.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText('new-secret', newlyCreatedSecret.secret)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-md shrink-0"
                  >
                    {copiedId === 'new-secret' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {keysError && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                {keysError}
              </p>
            )}

            {keys.length === 0 && !keysLoading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You have not created any API keys yet.
              </p>
            ) : keys.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">Prefix</th>
                      <th className="px-3 py-2 font-medium">Scopes</th>
                      <th className="px-3 py-2 font-medium">Last used</th>
                      <th className="px-3 py-2 font-medium">Expires</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {keys.map((key) => {
                      const status = getKeyStatus(key);
                      const isRevoked = Boolean(key.revokedAt);
                      return (
                        <tr key={key.id} className="bg-white dark:bg-slate-900">
                          <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {key.name}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                            {key.keyPrefix}…
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {key.scopes.join(', ')}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                            {formatShortDate(key.lastUsedAt)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                            {key.expiresAt ? formatShortDate(key.expiresAt) : 'Never'}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${status.className}`}
                            >
                              {status.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {!isRevoked ? (
                              <button
                                type="button"
                                disabled={revokingId === key.id}
                                onClick={() => void handleRevokeKey(key)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                {revokingId === key.id ? 'Revoking...' : 'Revoke'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {formatShortDate(key.revokedAt)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        )}
      </section>
      )}

      {/* Section 2: Sync State & External REST API Reference */}
      {activeSubTab === 'api' && (
      <section
        aria-labelledby="sync-api-heading"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2
              id="sync-api-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              External REST API &amp; Synchronizer feed
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              All agents, skills, stations, workflow policies, MCP servers, workflows, collections, and binary files are served from a single PostgreSQL-backed API.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadManifest()}
            disabled={manifestLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${manifestLoading ? 'animate-spin' : ''}`} />
            Refresh manifest
          </button>
        </div>

        {/* Live Base URL + Revision summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Base URL
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-slate-900 dark:text-slate-100 truncate">
                {apiBaseUrl}
              </code>
              <button
                type="button"
                onClick={() => void copyText('base-url', apiBaseUrl)}
                aria-label="Copy API base URL"
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {copiedId === 'base-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Current sync revision
            </div>
            <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
              {manifest ? `rev ${manifest.revision}` : manifestLoading ? 'Loading…' : '—'}
            </div>
            {manifest && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                ETag: {manifest.etag}
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Stored catalog items
            </div>
            {manifest ? (
              <div className="text-xs text-slate-800 dark:text-slate-200">
                {manifest.counts.definitions} {manifest.counts.definitions === 1 ? 'definition' : 'definitions'} ·{' '}
                {manifest.counts.workflows} {manifest.counts.workflows === 1 ? 'workflow' : 'workflows'} ·{' '}
                {manifest.counts.workflowCollections} {manifest.counts.workflowCollections === 1 ? 'collection' : 'collections'} ·{' '}
                {manifest.counts.mcpServers} MCP ·{' '}
                {manifest.counts.binaryFiles} {manifest.counts.binaryFiles === 1 ? 'file' : 'files'}
              </div>
            ) : (
              <div className="text-xs text-slate-500">—</div>
            )}
          </div>
        </div>

        {manifestError && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {manifestError}
          </p>
        )}

        {/* Copyable curl examples */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="API examples">
            {(Object.keys(snippets) as SnippetKey[]).map((key) => {
              const selected = activeSnippet === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveSnippet(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                      : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {snippets[key].label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400">
            {currentSnippet.description}
          </p>

          <div className="relative">
            <pre className="p-3.5 pr-20 text-xs font-mono bg-slate-950 text-slate-100 rounded-lg overflow-x-auto border border-slate-800">
              <code>{currentSnippet.command}</code>
            </pre>
            <button
              type="button"
              onClick={() => void copyText(`snippet-${activeSnippet}`, currentSnippet.command)}
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md border border-slate-700"
            >
              {copiedId === `snippet-${activeSnippet}` ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Endpoint overview table (collapsed by default to keep REST section scannable) */}
        <details
          data-testid="api-endpoints-disclosure"
          className="group border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
        >
          <summary className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100/80 dark:hover:bg-slate-900 cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 select-none [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <ChevronRight
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 transition-transform group-open:rotate-90"
                aria-hidden="true"
              />
              REST Endpoint Reference
            </span>
            <span className="font-mono tabular-nums text-[11px] font-normal text-slate-500 dark:text-slate-400">
              9 endpoints
            </span>
          </summary>
          <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2 font-medium">Endpoint</th>
                  <th className="px-3 py-2 font-medium">Methods</th>
                  <th className="px-3 py-2 font-medium">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-[11px]">
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/sync/manifest</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Lightweight revision + per-item SHA-256 hashes with ETag / 304 support
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/sync/changes</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Incremental upsert &amp; delete feed via ?sinceRevision=&lt;n&gt;
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/definitions</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET, POST, PUT, DELETE</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Agents, skills, stations, and workflow policies (?kind=agent|skill|station|workflow)
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/workflows</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET, POST, PUT, DELETE</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Published pipelines plus /workflows/:id/bundle?format=json|zip
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/collections</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET, POST, PUT, DELETE</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Multi-workflow bundles plus /collections/:id/bundle?format=json|zip
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/mcp-servers</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET, POST, PUT, DELETE</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Shared MCP server configurations (OpenCode &amp; GitHub/Claude JSON)
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/api/v1/binary-files</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET, POST, PATCH, DELETE</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Binary attachments and raw downloads at /binary-files/:id/content
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/scripts/download-workspace.sh</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Interactive Bash script to select, download, and unzip a workspace (?download=1 for file download)
                  </td>
                </tr>
                <tr className="bg-white dark:bg-slate-900">
                  <td className="px-3 py-2 text-slate-900 dark:text-slate-100">/scripts/download-workspace.ps1</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">GET</td>
                  <td className="px-3 py-2 font-sans text-xs text-slate-600 dark:text-slate-400">
                    Interactive PowerShell script (5.1+ / 7+) to select, download, and unzip a workspace (?download=1 for file download)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>
      )}
    </div>
  );
}
