export interface WorkspaceCliCommandOptions {
  workspaceSlug?: string;
  harness?: string;
}

export interface WorkspaceCliCommands {
  bashScriptUrl: string;
  bashDownloadUrl: string;
  powershellScriptUrl: string;
  powershellDownloadUrl: string;
  bashInteractive: string;
  powershellInteractive: string;
  bashDirect: string;
  powershellDirect: string;
}

function normalizeOrigin(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : 'http://localhost:3000';
}

function escapeBashSingleQuote(value: string): string {
  return value.replace(/'/g, "'\\''");
}

function escapePowerShellSingleQuote(value: string): string {
  return value.replace(/'/g, "''");
}

export function buildWorkspaceCliCommands(
  rawOrigin: string,
  options?: WorkspaceCliCommandOptions,
): WorkspaceCliCommands {
  const origin = normalizeOrigin(rawOrigin);
  const bashScriptUrl = `${origin}/scripts/download-workspace.sh`;
  const bashDownloadUrl = `${bashScriptUrl}?download=1`;
  const powershellScriptUrl = `${origin}/scripts/download-workspace.ps1`;
  const powershellDownloadUrl = `${powershellScriptUrl}?download=1`;

  const bashInteractive = `curl -fsSL '${escapeBashSingleQuote(bashScriptUrl)}' | bash`;
  const powershellInteractive = `irm '${escapePowerShellSingleQuote(powershellScriptUrl)}' | iex`;

  const slug = options?.workspaceSlug?.trim() || '<workspace-slug>';
  const harness = options?.harness?.trim();
  const includeHarness = Boolean(harness && harness !== 'auto');

  const bashArgs = [`--workspace '${escapeBashSingleQuote(slug)}'`];
  const psArgs = [`-Workspace '${escapePowerShellSingleQuote(slug)}'`];

  if (includeHarness && harness) {
    bashArgs.push(`--harness '${escapeBashSingleQuote(harness)}'`);
    psArgs.push(`-Harness '${escapePowerShellSingleQuote(harness)}'`);
  }

  const bashDirect = `curl -fsSL '${escapeBashSingleQuote(bashScriptUrl)}' | bash -s -- ${bashArgs.join(' ')}`;
  const powershellDirect = `& ([scriptblock]::Create((irm '${escapePowerShellSingleQuote(powershellScriptUrl)}'))) ${psArgs.join(' ')}`;

  return {
    bashScriptUrl,
    bashDownloadUrl,
    powershellScriptUrl,
    powershellDownloadUrl,
    bashInteractive,
    powershellInteractive,
    bashDirect,
    powershellDirect,
  };
}

export function buildWorkflowCliCommands(
  rawOrigin: string,
  workflowId: string,
  harness: string,
): { bash: string; powershell: string } {
  const origin = normalizeOrigin(rawOrigin);
  const bashScriptUrl = escapeBashSingleQuote(`${origin}/scripts/download-workspace.sh`);
  const powershellScriptUrl = escapePowerShellSingleQuote(`${origin}/scripts/download-workspace.ps1`);
  return {
    bash: `(set -o pipefail; curl -fsSL '${bashScriptUrl}' | bash -s -- --workflow '${escapeBashSingleQuote(workflowId)}' --harness '${escapeBashSingleQuote(harness)}')`,
    powershell: `& ([scriptblock]::Create((irm -UseBasicParsing -ErrorAction Stop '${powershellScriptUrl}'))) -Workflow '${escapePowerShellSingleQuote(workflowId)}' -Harness '${escapePowerShellSingleQuote(harness)}'`,
  };
}
