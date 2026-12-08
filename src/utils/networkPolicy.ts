import type { NetworkDestination, PipelineState, WorkflowNetworkPolicy } from '../types/pipeline';

export const MAX_NETWORK_DESTINATIONS = 50;
export const HTTP_OPERATIONS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
export const OPENCODE_AIR_GAP_DENIED_ACTIONS = ['webfetch', 'websearch', 'browser', 'execute'] as const;

export class NetworkPolicyError extends Error {}

export function openCodeAllowedFetchUrls(policy: WorkflowNetworkPolicy): string[] {
  const urls = new Set<string>();
  for (const destination of policy.destinations) {
    if (
      (destination.protocol !== 'http' && destination.protocol !== 'https') ||
      !destination.operations.includes('GET')
    ) continue;
    const defaultPort = destination.protocol === 'https' ? 443 : 80;
    const origin = `${destination.protocol}://${destination.host}`;
    if (destination.port === undefined || destination.port === defaultPort) {
      urls.add(`${origin}${destination.path}`);
    }
    if (destination.port !== undefined) {
      urls.add(`${origin}:${destination.port}${destination.path}`);
    }
  }
  return [...urls];
}

const SHARED_NETWORK_POLICY_KEY = 'pipespec_shared_network_policy_v1';

export function loadSharedNetworkPolicy(storage: Storage): WorkflowNetworkPolicy {
  const raw = storage.getItem(SHARED_NETWORK_POLICY_KEY);
  if (raw === null) return { enabled: true, destinations: [] };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new NetworkPolicyError('The shared network policy is not valid JSON.');
  }
  const policy = parseNetworkPolicy(value);
  if (!policy?.enabled) throw new NetworkPolicyError('The shared network policy must be enabled.');
  return policy;
}

export function saveSharedNetworkPolicy(storage: Storage, value: WorkflowNetworkPolicy): WorkflowNetworkPolicy {
  const policy = parseNetworkPolicy(value);
  if (!policy?.enabled) throw new NetworkPolicyError('The shared network policy must be enabled.');
  storage.setItem(SHARED_NETWORK_POLICY_KEY, JSON.stringify(policy));
  return policy;
}

export function applySharedNetworkPolicy(state: PipelineState, policy: WorkflowNetworkPolicy): PipelineState {
  const validated = parseNetworkPolicy(policy);
  if (!validated?.enabled) throw new NetworkPolicyError('The shared network policy must be enabled.');
  return { ...state, workflow: { ...state.workflow, networkPolicy: validated } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHost(host: string): boolean {
  if (host.length > 253 || host !== host.toLowerCase()) return false;
  if (!host.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    return false;
  }
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split('.');
    return parts.length === 4 && parts.every((part) =>
      /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255,
    );
  }
  return true;
}

export function parseNetworkPolicy(value: unknown): WorkflowNetworkPolicy | undefined {
  if (value === undefined) return undefined;
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => key !== 'enabled' && key !== 'destinations') ||
    typeof value.enabled !== 'boolean' ||
    !Array.isArray(value.destinations) ||
    value.destinations.length > MAX_NETWORK_DESTINATIONS
  ) {
    throw new NetworkPolicyError('Invalid network policy: expected an enabled flag and at most 50 destinations.');
  }

  const destinations: NetworkDestination[] = value.destinations.map((entry, index) => {
    const prefix = `Invalid network destination ${index + 1}`;
    if (!isRecord(entry) || Object.keys(entry).some(
      (key) => !['host', 'port', 'protocol', 'operations', 'path'].includes(key),
    )) throw new NetworkPolicyError(`${prefix}: unexpected fields.`);
    const { host, port, protocol, operations, path } = entry;
    if (typeof host !== 'string' || !isHost(host)) {
      throw new NetworkPolicyError(`${prefix}: use an exact lowercase hostname or IPv4 address.`);
    }
    if (port !== undefined && (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535)) {
      throw new NetworkPolicyError(`${prefix}: port must be between 1 and 65535.`);
    }
    if (protocol !== 'http' && protocol !== 'https' && protocol !== 'tcp' && protocol !== 'udp') {
      throw new NetworkPolicyError(`${prefix}: unsupported protocol.`);
    }
    const allowed: readonly string[] = protocol === 'http' || protocol === 'https'
      ? HTTP_OPERATIONS
      : protocol === 'tcp' ? ['CONNECT'] : ['SEND'];
    if (
      !Array.isArray(operations) || operations.length === 0 ||
      !operations.every((op): op is string => typeof op === 'string' && allowed.includes(op)) ||
      new Set(operations).size !== operations.length
    ) throw new NetworkPolicyError(`${prefix}: select valid, distinct operations.`);
    if (protocol === 'http' || protocol === 'https') {
      if (typeof path !== 'string' || path.length > 512 || !/^\/[a-zA-Z0-9._~/-]*$/.test(path)) {
        throw new NetworkPolicyError(`${prefix}: provide an exact HTTP path without a query or wildcard.`);
      }
      if (path.includes('//') || path.split('/').some((part) => part === '.' || part === '..')) {
        throw new NetworkPolicyError(`${prefix}: path traversal is not allowed.`);
      }
    } else if (path !== undefined) {
      throw new NetworkPolicyError(`${prefix}: paths are only supported for HTTP and HTTPS.`);
    }
    return {
      host,
      ...(port !== undefined ? { port } : {}),
      protocol,
      operations,
      ...(typeof path === 'string' ? { path } : {}),
    };
  });
  return { enabled: value.enabled, destinations };
}

export function networkPolicyMarkdown(value: unknown): string[] {
  const policy = parseNetworkPolicy(value);
  if (!policy?.enabled) return [];
  const lines = [
    '## Air-gapped network policy',
    '',
    'Do not use a browser, web search, or browser tools. Do not make network calls unless explicitly listed below. This applies to all tools, commands, MCP servers, agents, and subprocesses.',
    'Only the listed protocol, host, path, and operations are permitted. A listed port must match exactly; an unspecified port permits any port. Do not follow redirects to unlisted destinations or use proxies, tunnels, or alternative routes to bypass this policy.',
    'HTTP query parameters are not permitted. TCP CONNECT and UDP SEND entries permit only connections or datagrams to the listed server and, when specified, port.',
    'If a required call is not listed, stop and request an authorized policy change. Never assume that a destination is permitted.',
    '',
    'This policy is advisory; the execution environment must independently enforce network restrictions.',
    '',
  ];
  if (policy.destinations.length === 0) {
    lines.push('No network calls are permitted.', '');
  } else {
    lines.push('Allowed calls:', '');
    for (const destination of policy.destinations) {
      const path = destination.path === undefined ? '' : `, path \`${destination.path}\``;
      const target = destination.port === undefined
        ? `\`${destination.host}\` (any port)`
        : `\`${destination.host}:${destination.port}\``;
      lines.push(`- ${destination.protocol.toUpperCase()} to ${target}${path}; operations: ${destination.operations.join(', ')}.`);
    }
    lines.push('');
  }
  return lines;
}
