import { useState } from 'react';
import { AlertTriangle, Info, Plus, Server, Shield, Trash2 } from 'lucide-react';
import type { NetworkProtocol, WorkflowNetworkPolicy } from '../../types/pipeline';
import { HTTP_OPERATIONS, MAX_NETWORK_DESTINATIONS, OPENCODE_AIR_GAP_DENIED_ACTIONS, openCodeAllowedFetchUrls, parseNetworkPolicy } from '../../utils/networkPolicy';

interface NetworkPolicySettingsProps {
  policy: WorkflowNetworkPolicy;
  onChange: (policy: WorkflowNetworkPolicy) => boolean;
}

export function NetworkPolicySettings({ policy, onChange }: NetworkPolicySettingsProps) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('');
  const [protocol, setProtocol] = useState<NetworkProtocol>('https');
  const [path, setPath] = useState('/');
  const [operations, setOperations] = useState<string[]>(['GET']);
  const [error, setError] = useState<string | null>(null);
  const current = policy;
  const allowedFetchUrls = openCodeAllowedFetchUrls(current);
  const isHttp = protocol === 'http' || protocol === 'https';
  const inputClass = 'w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:cursor-not-allowed';

  const addDestination = () => {
    if (!current.enabled) return;
    try {
      const next = parseNetworkPolicy({
        ...current,
        destinations: [
          ...current.destinations,
          {
            host: host.trim().toLowerCase(),
            ...(port.trim() ? { port: Number(port) } : {}),
            protocol,
            operations,
            ...(isHttp ? { path } : {}),
          },
        ],
      });
      if (!next) return;
      if (!onChange(next)) return;
      setHost('');
      setPort('');
      setPath('/');
      setOperations(isHttp ? ['GET'] : [protocol === 'tcp' ? 'CONNECT' : 'SEND']);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add destination.');
    }
  };

  return (
    <section aria-labelledby="network-policy-heading" className="space-y-4 sm:space-y-5">
      <div className="flex items-center gap-2">
        <Shield className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        <input
          id="network-policy-enabled"
          type="checkbox"
          checked={current.enabled}
          onChange={(event) => {
            if (!event.target.checked) setError(null);
            onChange({ ...current, enabled: event.target.checked });
          }}
          className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
        />
        <h2 id="network-policy-heading" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          <label htmlFor="network-policy-enabled" className="cursor-pointer">Air-gapped network policy</label>
        </h2>
        <span
          role="img"
          tabIndex={0}
          title="Stored in this browser. When enabled, applied to every workflow export. When disabled, the policy is omitted and destinations are retained."
          aria-label="Stored in this browser. When enabled, applied to every workflow export. When disabled, the policy is omitted and destinations are retained."
          className="inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>

      {current.enabled ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <p>
            This policy is guidance, not enforcement. The execution environment must enforce network restrictions.
            Browser use is prohibited; only listed calls are allowed.
          </p>
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Policy disabled. Exports omit network restrictions; saved destinations are retained.
        </p>
      )}

      {current.enabled && (
        <details className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <summary className="cursor-pointer font-display text-sm font-semibold text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded">
            OpenCode permissions
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              OpenCode V2 exports deny these tools by default, including Code Mode because it can make HTTP requests.
              Web fetch is allowed for the exact URLs below when GET is listed.
            </p>
            <ul className="flex flex-wrap gap-2">
              {OPENCODE_AIR_GAP_DENIED_ACTIONS.map((action) => (
                <li key={action} className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                  {action}: {action === 'webfetch' ? 'deny by default' : 'deny'}
                </li>
              ))}
            </ul>
            {allowedFetchUrls.length > 0 && (
              <ul className="space-y-1">
                {allowedFetchUrls.map((url) => (
                  <li key={url} className="text-xs font-mono text-slate-700 dark:text-slate-300 break-all">webfetch: allow {url}</li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Without a specified port, OpenCode allows only URLs that omit the port.
              Other methods, TCP and UDP are not represented in web fetch permissions.
              Shell commands, MCP servers, redirects, and other processes are not restricted by these rules.
              Enforce the destination allowlist independently in the execution environment.
            </p>
          </div>
        </details>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
        <section
          aria-labelledby="allowed-destinations-heading"
          aria-disabled={!current.enabled}
          className={`min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden transition-opacity ${
            current.enabled ? '' : 'opacity-60'
          }`}
        >
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 id="allowed-destinations-heading" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Allowed destinations ({current.destinations.length})
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {current.enabled ? 'An empty list denies all network calls.' : 'Saved for use when the policy is enabled.'}
            </p>
          </div>
          {current.destinations.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <Server className="w-5 h-5 mx-auto mb-2 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              {current.enabled ? 'No destinations allowed. Add a destination to permit specific calls.' : 'No saved destinations. Enable the policy to restrict network calls.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {current.destinations.map((destination, index) => (
                <li key={`${destination.protocol}-${destination.host}-${destination.port}-${destination.path || ''}-${index}`} className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">{destination.protocol.toUpperCase()}</span>
                      <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 break-all">{destination.host}{destination.port === undefined ? ' (any port)' : `:${destination.port}`}</span>
                    </div>
                    {destination.path !== undefined && (
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">{destination.path}</div>
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{destination.operations.join(', ')}</div>
                  </div>
                  <button
                    type="button"
                    disabled={!current.enabled}
                    onClick={() => {
                      if (!current.enabled) return;
                      onChange({
                        ...current,
                        destinations: current.destinations.filter((_, itemIndex) => itemIndex !== index),
                      });
                    }}
                    aria-label={`Remove destination ${destination.host}${destination.port === undefined ? ' (any port)' : `:${destination.port}`}`}
                    className="inline-flex items-center gap-1 shrink-0 px-2 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:text-slate-500 dark:disabled:hover:text-slate-400 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="add-destination-heading"
          aria-disabled={!current.enabled}
          className={`min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4 transition-opacity ${
            current.enabled ? '' : 'opacity-60'
          }`}
        >
          <div>
            <h3 id="add-destination-heading" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Add allowed destination
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {current.enabled
                ? 'Specify an exact host and permitted calls. Leaving the port blank permits any port.'
                : 'Enable the air-gapped network policy to add allowed destinations.'}
            </p>
          </div>
          <fieldset disabled={!current.enabled} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 space-y-1">
                <span>Host</span>
                <input aria-label="Network destination host" disabled={!current.enabled} className={inputClass} value={host} onChange={(event) => setHost(event.target.value)} placeholder="api.internal" />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 space-y-1">
                <span>Port (optional)</span>
                <input aria-label="Network destination port" disabled={!current.enabled} className={inputClass} value={port} onChange={(event) => setPort(event.target.value)} type="number" min="1" max="65535" placeholder="Any port" />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 space-y-1">
                <span>Protocol</span>
                <select aria-label="Network destination protocol" disabled={!current.enabled} className={inputClass} value={protocol} onChange={(event) => {
                  const next = event.target.value;
                  if (next !== 'http' && next !== 'https' && next !== 'tcp' && next !== 'udp') return;
                  setProtocol(next);
                  setOperations(next === 'tcp' ? ['CONNECT'] : next === 'udp' ? ['SEND'] : ['GET']);
                }}>
                  <option value="https">HTTPS</option>
                  <option value="http">HTTP</option>
                  <option value="tcp">TCP</option>
                  <option value="udp">UDP</option>
                </select>
              </label>
              {isHttp && (
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 space-y-1">
                  <span>Exact path</span>
                  <input aria-label="Network destination path" disabled={!current.enabled} className={inputClass} value={path} onChange={(event) => setPath(event.target.value)} />
                </label>
              )}
            </div>
            {isHttp && (
              <fieldset disabled={!current.enabled} className="space-y-2">
                <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">Allowed HTTP methods</legend>
                <div className="flex flex-wrap gap-2">
                  {HTTP_OPERATIONS.map((operation) => (
                    <label key={operation} className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md ${current.enabled ? '' : 'cursor-not-allowed'}`}>
                      <input type="checkbox" disabled={!current.enabled} checked={operations.includes(operation)} onChange={(event) => setOperations(
                        event.target.checked ? [...operations, operation] : operations.filter((item) => item !== operation),
                      )} />
                      {operation}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
            <button type="button" onClick={addDestination} disabled={!current.enabled || current.destinations.length >= MAX_NETWORK_DESTINATIONS} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add allowed destination
            </button>
          </fieldset>
        </section>
      </div>
    </section>
  );
}
