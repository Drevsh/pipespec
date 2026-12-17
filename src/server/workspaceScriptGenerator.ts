export const WORKSPACE_SCRIPT_PATHS = {
  bash: '/scripts/download-workspace.sh',
  powershell: '/scripts/download-workspace.ps1',
} as const;

export const VALID_SCRIPT_HARNESSES = [
  'auto',
  'opencode',
  'claude-code',
  'github-copilot',
  'generic',
] as const;

export type ScriptHarnessOption = (typeof VALID_SCRIPT_HARNESSES)[number];

const FALLBACK_ORIGIN = 'http://localhost:3000';
const SAFE_HOST_PATTERN =
  /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*|\[[0-9A-Fa-f:]+\])(?::[0-9]{1,5})?$/;

export interface ScriptOriginInput {
  configuredAppUrl?: string;
  forwardedProto?: string | string[];
  forwardedHost?: string | string[];
  protocol?: string;
  host?: string;
}

function firstHeaderValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return (value[0] ?? '').split(',')[0].trim();
  }
  if (typeof value === 'string') {
    return value.split(',')[0].trim();
  }
  return '';
}

/**
 * Validates and normalizes an HTTP(S) origin string so it is safe to embed
 * inside single-quoted Bash and PowerShell literals without injection risk.
 */
export function sanitizeScriptOrigin(rawUrl: string | undefined | null): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  // Reject whitespace, control characters, quotes, shell/PowerShell metacharacters
  if (/[\s'"`$;|&<>\\()[\]{}\r\n\0]/.test(trimmed.replace(/^https?:\/\/\[[0-9A-Fa-f:]+\]/, 'http://ipv6'))) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (!SAFE_HOST_PATTERN.test(parsed.host)) {
    return null;
  }
  return `${parsed.protocol}//${parsed.host}`;
}

/**
 * Resolves the safe public origin URL for served download scripts.
 * Prefers a validated request Host / X-Forwarded-Host so scripts work on both
 * localhost and deployed preview/production URLs, falling back to APP_URL or localhost.
 */
export function resolveScriptOrigin(input: ScriptOriginInput): string {
  const rawProto = firstHeaderValue(input.forwardedProto) || (input.protocol ?? '').trim();
  const rawHost = firstHeaderValue(input.forwardedHost) || (input.host ?? '').trim();

  if (rawHost) {
    const proto = rawProto.toLowerCase() === 'https' ? 'https' : 'http';
    const candidate = sanitizeScriptOrigin(`${proto}://${rawHost}`);
    if (candidate) {
      return candidate;
    }
  }

  const configured = sanitizeScriptOrigin(input.configuredAppUrl);
  if (configured) {
    return configured;
  }

  return FALLBACK_ORIGIN;
}

/**
 * Generates an interactive Bash script that lists PipeSpec workspaces,
 * prompts the user to pick a workspace and export harness (with the workspace's
 * default pre-selected), downloads the ZIP bundle, and safely unzips it into
 * the current directory (or --dir). A workflow ID can be supplied instead.
 *
 * Pure ASCII only to guarantee maximum shell/terminal compatibility.
 */
export function generateBashWorkspaceScript(baseOrigin: string): string {
  const safeOrigin = sanitizeScriptOrigin(baseOrigin) ?? FALLBACK_ORIGIN;

  return `#!/usr/bin/env bash
# PipeSpec Workspace Downloader (Bash)
# Served by: ${safeOrigin}${WORKSPACE_SCRIPT_PATHS.bash}
#
# Interactive usage:
#   curl -fsSL '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.bash}' | bash
#
# Non-interactive usage:
#   curl -fsSL '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.bash}' | bash -s -- --workspace <slug-or-id> [--harness opencode] [--dir .] [--force]
#   curl -fsSL '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.bash}' | bash -s -- --workflow <id> [--harness opencode] [--dir .] [--force]

set -euo pipefail

DEFAULT_BASE_URL='${safeOrigin}'
BASE_URL="\${PIPESPEC_URL:-$DEFAULT_BASE_URL}"
API_KEY="\${PIPESPEC_API_KEY:-}"
WORKSPACE_ARG="\${PIPESPEC_WORKSPACE:-}"
WORKSPACE_OPTION=0
WORKFLOW_ARG=""
HARNESS_ARG="\${PIPESPEC_HARNESS:-}"
TARGET_DIR="\${PIPESPEC_DIR:-.}"
FORCE_OVERWRITE=0
LIST_ONLY=0

TEMP_DIR=""

cleanup() {
  if [[ -n "$TEMP_DIR" && -d "$TEMP_DIR" ]]; then
    rm -rf "$TEMP_DIR"
  fi
}
trap cleanup EXIT

print_usage() {
  cat <<'EOF'
PipeSpec Workspace Downloader (Bash)

Usage:
  download-workspace.sh [options]
  curl -fsSL <server-url>/scripts/download-workspace.sh | bash
  curl -fsSL <server-url>/scripts/download-workspace.sh | bash -s -- [options]

Options:
  -u, --url <url>             PipeSpec server URL (default: baked server URL or $PIPESPEC_URL)
  -w, --workspace <id|slug>   Select workspace by ID, slug, or name (skip workspace prompt)
      --workflow <id>         Download a published workflow by ID instead of a workspace
  -H, --harness <harness>     Export harness: auto, opencode, claude-code, github-copilot, generic
  -d, --dir <path>            Destination directory to unzip into (default: current directory '.')
  -k, --api-key <token>       Optional API key (recommended: use $PIPESPEC_API_KEY env var instead)
  -f, --force                 Overwrite existing files without prompting
  -l, --list                  List available workspaces and exit
  -h, --help                  Show this help message

Environment variables:
  PIPESPEC_URL                Override PipeSpec server URL
  PIPESPEC_API_KEY            Optional Bearer API key for authenticated endpoints
  PIPESPEC_WORKSPACE          Default workspace ID or slug
  PIPESPEC_HARNESS            Default export harness
  PIPESPEC_DIR                Default destination directory
EOF
}

err() {
  printf 'Error: %s\\n' "$*" >&2
}

info() {
  printf '%s\\n' "$*"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -u|--url)
      [[ $# -ge 2 ]] || { err "Missing value for $1"; exit 1; }
      BASE_URL="$2"
      shift 2
      ;;
    -w|--workspace)
      [[ $# -ge 2 ]] || { err "Missing value for $1"; exit 1; }
      WORKSPACE_ARG="$2"
      WORKSPACE_OPTION=1
      shift 2
      ;;
    --workflow)
      [[ $# -ge 2 && -n "$2" ]] || { err "Missing value for $1"; exit 1; }
      WORKFLOW_ARG="$2"
      shift 2
      ;;
    -H|--harness)
      [[ $# -ge 2 ]] || { err "Missing value for $1"; exit 1; }
      HARNESS_ARG="$2"
      shift 2
      ;;
    -d|--dir)
      [[ $# -ge 2 ]] || { err "Missing value for $1"; exit 1; }
      TARGET_DIR="$2"
      shift 2
      ;;
    -k|--api-key)
      [[ $# -ge 2 ]] || { err "Missing value for $1"; exit 1; }
      API_KEY="$2"
      shift 2
      ;;
    -f|--force)
      FORCE_OVERWRITE=1
      shift
      ;;
    -l|--list)
      LIST_ONLY=1
      shift
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      err "Unknown option: $1 (use --help for usage)"
      exit 1
      ;;
  esac
done

if [[ -n "$WORKFLOW_ARG" && ( "$WORKSPACE_OPTION" -eq 1 || "$LIST_ONLY" -eq 1 ) ]]; then
  err "--workflow cannot be combined with --workspace or --list."
  exit 1
fi

BASE_URL="\${BASE_URL%/}"
if [[ ! "$BASE_URL" =~ ^https?:// ]]; then
  err "Invalid server URL '$BASE_URL'. Expected http:// or https:// URL."
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  err "Required tool 'curl' was not found in PATH."
  exit 1
fi

if [[ -z "$WORKFLOW_ARG" ]]; then
JSON_TOOL=""
if command -v python3 >/dev/null 2>&1; then
  JSON_TOOL="python3"
elif command -v jq >/dev/null 2>&1; then
  JSON_TOOL="jq"
elif command -v node >/dev/null 2>&1; then
  JSON_TOOL="node"
else
  err "One of 'python3', 'jq', or 'node' is required to parse the workspace catalog JSON."
  exit 1
fi
fi

ZIP_TOOL=""
if command -v unzip >/dev/null 2>&1; then
  ZIP_TOOL="unzip"
elif command -v python3 >/dev/null 2>&1; then
  ZIP_TOOL="python3"
else
  err "Either 'unzip' or 'python3' is required to extract bundle archives."
  exit 1
fi

TEMP_DIR="$(mktemp -d)"
CURL_AUTH_ARGS=()
if [[ -n "$API_KEY" ]]; then
  AUTH_CFG="$TEMP_DIR/curl-auth.cfg"
  umask 077
  printf 'header = "Authorization: Bearer %s"\\n' "$API_KEY" > "$AUTH_CFG"
  CURL_AUTH_ARGS=(-K "$AUTH_CFG")
fi

# Read user input from /dev/tty so interactive prompts work even when run via 'curl | bash'.
prompt_read() {
  local prompt_text="$1"
  local __var_name="$2"
  local reply=""

  if [[ -r /dev/tty && -w /dev/tty ]]; then
    printf '%s' "$prompt_text" > /dev/tty
    if ! IFS= read -r reply < /dev/tty; then
      printf '\\n' > /dev/tty
      err "Input cancelled."
      exit 1
    fi
  elif [[ -t 0 ]]; then
    printf '%s' "$prompt_text"
    if ! IFS= read -r reply; then
      printf '\\n'
      err "Input cancelled."
      exit 1
    fi
  else
    err "No interactive terminal available. Pass --workspace <slug-or-id> (and optionally --harness, --force) for non-interactive use."
    exit 1
  fi

  printf -v "$__var_name" '%s' "$reply"
}

validate_harness() {
  local val="$1"
  case "$val" in
    auto|opencode|claude-code|github-copilot|generic)
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

if [[ -z "$WORKFLOW_ARG" ]]; then
COLLECTIONS_JSON="$TEMP_DIR/collections.json"
HTTP_CODE="$(curl -sS -L "\${CURL_AUTH_ARGS[@]}" -H 'Accept: application/json' -o "$COLLECTIONS_JSON" -w '%{http_code}' "$BASE_URL/api/v1/collections")"

if [[ "$HTTP_CODE" != "200" ]]; then
  err "Failed to fetch workspaces from $BASE_URL/api/v1/collections (HTTP $HTTP_CODE)."
  if [[ -s "$COLLECTIONS_JSON" ]]; then
    head -c 400 "$COLLECTIONS_JSON" >&2
    printf '\\n' >&2
  fi
  exit 1
fi

parse_collections() {
  case "$JSON_TOOL" in
    python3)
      python3 - "$COLLECTIONS_JSON" <<'PYEOF'
import json, sys
with open(sys.argv[1], 'r', encoding='utf-8') as f:
    data = json.load(f)
items = data.get('collections', [])
if not isinstance(items, list):
    items = []
def clean(v):
    return str(v or '').replace('\\t', ' ').replace('\\r', ' ').replace('\\n', ' ').strip()
for c in items:
    if not isinstance(c, dict):
        continue
    wf_ids = c.get('workflowIds')
    wf_count = len(wf_ids) if isinstance(wf_ids, list) else 0
    pref = clean(c.get('preferredHarness')) or 'auto'
    print('\\t'.join([
        clean(c.get('id')),
        clean(c.get('slug')),
        clean(c.get('name')),
        pref,
        str(wf_count),
        clean(c.get('description')),
    ]))
PYEOF
      ;;
    jq)
      jq -r '(.collections // [])[] | [
        (.id // "" | tostring | gsub("[\\t\\r\\n]+"; " ")),
        (.slug // "" | tostring | gsub("[\\t\\r\\n]+"; " ")),
        (.name // "" | tostring | gsub("[\\t\\r\\n]+"; " ")),
        ((.preferredHarness // "auto") | tostring | gsub("[\\t\\r\\n]+"; " ")),
        ((.workflowIds // []) | length | tostring),
        (.description // "" | tostring | gsub("[\\t\\r\\n]+"; " "))
      ] | @tsv' "$COLLECTIONS_JSON"
      ;;
    node)
      node - "$COLLECTIONS_JSON" <<'JSEOF'
const fs = require('node:fs');
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const items = Array.isArray(data.collections) ? data.collections : [];
const clean = (v) => String(v ?? '').replace(/[\\t\\r\\n]+/g, ' ').trim();
for (const c of items) {
  if (!c || typeof c !== 'object') continue;
  const wfCount = Array.isArray(c.workflowIds) ? c.workflowIds.length : 0;
  const pref = clean(c.preferredHarness) || 'auto';
  console.log([clean(c.id), clean(c.slug), clean(c.name), pref, String(wfCount), clean(c.description)].join('\\t'));
}
JSEOF
      ;;
  esac
}

WS_IDS=()
WS_SLUGS=()
WS_NAMES=()
WS_HARNESSES=()
WS_WF_COUNTS=()
WS_DESCS=()

while IFS=$'\\t' read -r col_id col_slug col_name col_harness col_wf_count col_desc; do
  [[ -z "$col_id" ]] && continue
  WS_IDS+=("$col_id")
  WS_SLUGS+=("$col_slug")
  WS_NAMES+=("$col_name")
  WS_HARNESSES+=("\${col_harness:-auto}")
  WS_WF_COUNTS+=("\${col_wf_count:-0}")
  WS_DESCS+=("$col_desc")
done < <(parse_collections)

WS_COUNT="\${#WS_IDS[@]}"
if [[ "$WS_COUNT" -eq 0 ]]; then
  err "No workspaces found on $BASE_URL."
  exit 1
fi

print_workspaces() {
  info ""
  info "Available workspaces on $BASE_URL:"
  local i idx wf_label
  for ((i = 0; i < WS_COUNT; i++)); do
    idx=$((i + 1))
    wf_label="workflows"
    if [[ "\${WS_WF_COUNTS[$i]}" == "1" ]]; then
      wf_label="workflow"
    fi
    printf '  %d) %s [%s] (%s %s, default: %s)\\n' \\
      "$idx" "\${WS_NAMES[$i]}" "\${WS_SLUGS[$i]}" "\${WS_WF_COUNTS[$i]}" "$wf_label" "\${WS_HARNESSES[$i]}"
    if [[ -n "\${WS_DESCS[$i]}" ]]; then
      printf '     %s\\n' "\${WS_DESCS[$i]}"
    fi
  done
  info ""
}

if [[ "$LIST_ONLY" -eq 1 ]]; then
  print_workspaces
  exit 0
fi

SELECTED_INDEX=-1
if [[ -n "$WORKSPACE_ARG" ]]; then
  target_lower="$(printf '%s' "$WORKSPACE_ARG" | tr '[:upper:]' '[:lower:]')"
  for ((i = 0; i < WS_COUNT; i++)); do
    id_lower="$(printf '%s' "\${WS_IDS[$i]}" | tr '[:upper:]' '[:lower:]')"
    slug_lower="$(printf '%s' "\${WS_SLUGS[$i]}" | tr '[:upper:]' '[:lower:]')"
    name_lower="$(printf '%s' "\${WS_NAMES[$i]}" | tr '[:upper:]' '[:lower:]')"
    if [[ "$target_lower" == "$id_lower" || "$target_lower" == "$slug_lower" || "$target_lower" == "$name_lower" ]]; then
      SELECTED_INDEX="$i"
      break
    fi
  done
  if [[ "$SELECTED_INDEX" -lt 0 ]]; then
    err "Workspace '$WORKSPACE_ARG' not found."
    print_workspaces
    exit 1
  fi
else
  print_workspaces
  while true; do
    prompt_read "Select a workspace [1-$WS_COUNT]: " ws_choice
    ws_choice="$(printf '%s' "$ws_choice" | tr -d '[:space:]')"
    if [[ "$ws_choice" =~ ^[0-9]+$ ]] && (( ws_choice >= 1 && ws_choice <= WS_COUNT )); then
      SELECTED_INDEX=$((ws_choice - 1))
      break
    fi
    err "Please enter a number between 1 and $WS_COUNT."
  done
fi

SELECTED_ID="\${WS_IDS[$SELECTED_INDEX]}"
SELECTED_SLUG="\${WS_SLUGS[$SELECTED_INDEX]}"
SELECTED_NAME="\${WS_NAMES[$SELECTED_INDEX]}"
DEFAULT_HARNESS="\${WS_HARNESSES[$SELECTED_INDEX]}"
if ! validate_harness "$DEFAULT_HARNESS"; then
  DEFAULT_HARNESS="auto"
fi

SELECTED_HARNESS=""
if [[ -n "$HARNESS_ARG" ]]; then
  HARNESS_LOWER="$(printf '%s' "$HARNESS_ARG" | tr '[:upper:]' '[:lower:]')"
  if ! validate_harness "$HARNESS_LOWER"; then
    err "Invalid harness '$HARNESS_ARG'. Expected one of: auto, opencode, claude-code, github-copilot, generic."
    exit 1
  fi
  SELECTED_HARNESS="$HARNESS_LOWER"
else
  info ""
  info "Export target harness for '$SELECTED_NAME':"
  if [[ "$DEFAULT_HARNESS" == "auto" ]]; then
    info "  0) auto (Workspace recommended default) [default]"
  else
    info "  0) auto (Workspace recommended default)"
  fi
  for pair in "1:opencode:OpenCode" "2:claude-code:Claude Code" "3:github-copilot:GitHub Copilot" "4:generic:Generic"; do
    num="\${pair%%:*}"
    rest="\${pair#*:}"
    h_id="\${rest%%:*}"
    h_label="\${rest#*:}"
    if [[ "$h_id" == "$DEFAULT_HARNESS" ]]; then
      printf '  %s) %s (%s) [default]\\n' "$num" "$h_id" "$h_label"
    else
      printf '  %s) %s (%s)\\n' "$num" "$h_id" "$h_label"
    fi
  done
  info ""
  while true; do
    prompt_read "Select export harness [0-4] (Enter for $DEFAULT_HARNESS): " h_choice
    h_choice="$(printf '%s' "$h_choice" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
    if [[ -z "$h_choice" ]]; then
      SELECTED_HARNESS="$DEFAULT_HARNESS"
      break
    fi
    case "$h_choice" in
      0|auto) SELECTED_HARNESS="auto"; break ;;
      1|opencode) SELECTED_HARNESS="opencode"; break ;;
      2|claude-code) SELECTED_HARNESS="claude-code"; break ;;
      3|github-copilot) SELECTED_HARNESS="github-copilot"; break ;;
      4|generic) SELECTED_HARNESS="generic"; break ;;
      *)
        err "Invalid selection '$h_choice'. Enter 0-4, a harness name, or press Enter for $DEFAULT_HARNESS."
        ;;
    esac
  done
fi

else
  if [[ ! "$WORKFLOW_ARG" =~ ^[A-Za-z0-9_-]+$ || "\${#WORKFLOW_ARG}" -gt 128 ]]; then
    err "Invalid workflow ID: $WORKFLOW_ARG"
    exit 1
  fi
  SELECTED_ID="$WORKFLOW_ARG"
  SELECTED_NAME="$WORKFLOW_ARG"
  SELECTED_SLUG="$WORKFLOW_ARG"
  SELECTED_HARNESS="\${HARNESS_ARG:-auto}"
  SELECTED_HARNESS="$(printf '%s' "$SELECTED_HARNESS" | tr '[:upper:]' '[:lower:]')"
  if ! validate_harness "$SELECTED_HARNESS"; then
    err "Invalid harness '$HARNESS_ARG'. Expected one of: auto, opencode, claude-code, github-copilot, generic."
    exit 1
  fi
fi

if [[ ! "$SELECTED_ID" =~ ^[A-Za-z0-9._-]+$ ]]; then
  err "Invalid resource ID: $SELECTED_ID"
  exit 1
fi

RESOURCE_TYPE="workspace"
RESOURCE_PATH="collections"
if [[ -n "$WORKFLOW_ARG" ]]; then
  RESOURCE_TYPE="workflow"
  RESOURCE_PATH="workflows"
fi
BUNDLE_URL="$BASE_URL/api/v1/$RESOURCE_PATH/$SELECTED_ID/bundle?format=zip"
if [[ "$SELECTED_HARNESS" != "auto" ]]; then
  BUNDLE_URL="$BUNDLE_URL&harness=$SELECTED_HARNESS"
fi

ZIP_FILE="$TEMP_DIR/workspace.zip"
info ""
info "Downloading $RESOURCE_TYPE '$SELECTED_NAME' (harness: $SELECTED_HARNESS)..."
DL_CODE="$(curl -sS -L "\${CURL_AUTH_ARGS[@]}" -o "$ZIP_FILE" -w '%{http_code}' "$BUNDLE_URL")"

if [[ "$DL_CODE" != "200" ]]; then
  err "Failed to download $RESOURCE_TYPE bundle (HTTP $DL_CODE)."
  if [[ -s "$ZIP_FILE" ]]; then
    head -c 400 "$ZIP_FILE" >&2
    printf '\\n' >&2
  fi
  exit 1
fi

list_zip_entries() {
  if [[ "$ZIP_TOOL" == "unzip" ]]; then
    unzip -Z1 "$ZIP_FILE"
  else
    python3 - "$ZIP_FILE" <<'PYEOF'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'r') as zf:
    for info in zf.infolist():
        print(info.filename)
PYEOF
  fi
}

CONFLICTS=()
FILE_ENTRY_COUNT=0
while IFS= read -r entry; do
  [[ -z "$entry" ]] && continue
  # Block unsafe archive paths (absolute paths, backslashes, drive prefixes, '..' traversal)
  if [[ "$entry" == /* || "$entry" == *\\\\* || "$entry" =~ ^[A-Za-z]: ]]; then
    err "Refusing to extract unsafe archive path: $entry"
    exit 1
  fi
  case "/$entry/" in
    */../*)
      err "Refusing to extract unsafe archive path: $entry"
      exit 1
      ;;
  esac
  if [[ "$entry" != */ ]]; then
    FILE_ENTRY_COUNT=$((FILE_ENTRY_COUNT + 1))
    if [[ -e "$TARGET_DIR/$entry" ]]; then
      CONFLICTS+=("$entry")
    fi
  fi
done < <(list_zip_entries)

if [[ "\${#CONFLICTS[@]}" -gt 0 && "$FORCE_OVERWRITE" -eq 0 ]]; then
  info ""
  info "Warning: \${#CONFLICTS[@]} existing file(s) in '$TARGET_DIR' will be overwritten:"
  shown=0
  for conflict_path in "\${CONFLICTS[@]}"; do
    printf '  - %s\\n' "$conflict_path"
    shown=$((shown + 1))
    if [[ "$shown" -ge 5 ]]; then
      if [[ "\${#CONFLICTS[@]}" -gt 5 ]]; then
        printf '  ... and %d more\\n' $((\${#CONFLICTS[@]} - 5))
      fi
      break
    fi
  done
  prompt_read "Overwrite existing files? [y/N]: " overwrite_reply
  overwrite_reply="$(printf '%s' "$overwrite_reply" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  if [[ "$overwrite_reply" != "y" && "$overwrite_reply" != "yes" ]]; then
    info "Aborted without modifying existing files."
    exit 0
  fi
fi

mkdir -p "$TARGET_DIR"
info "Extracting $FILE_ENTRY_COUNT file(s) into '$TARGET_DIR'..."

if [[ "$ZIP_TOOL" == "unzip" ]]; then
  unzip -oq "$ZIP_FILE" -d "$TARGET_DIR"
else
  python3 - "$ZIP_FILE" "$TARGET_DIR" <<'PYEOF'
import os, shutil, sys, zipfile
zip_path, dest_dir = sys.argv[1], os.path.abspath(sys.argv[2])
dest_prefix = dest_dir if dest_dir.endswith(os.sep) else dest_dir + os.sep
with zipfile.ZipFile(zip_path, 'r') as zf:
    for member in zf.infolist():
        rel = member.filename
        if not rel or rel.endswith('/'):
            continue
        target = os.path.abspath(os.path.join(dest_dir, rel))
        if not target.startswith(dest_prefix):
            raise SystemExit(f'Refusing to extract unsafe archive path: {rel}')
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with zf.open(member, 'r') as src, open(target, 'wb') as dst:
            shutil.copyfileobj(src, dst)
PYEOF
fi

info "Done! Extracted $RESOURCE_TYPE '$SELECTED_NAME' ($SELECTED_SLUG) into '$TARGET_DIR'."
`;
}

/**
 * Generates an interactive PowerShell script (Windows PowerShell 5.1+ & PowerShell 7+)
 * that lists PipeSpec workspaces, prompts the user to pick a workspace and export harness
 * (with the workspace's default pre-selected), downloads the ZIP bundle, and safely unzips
 * it directly into the current directory (or -OutDir). A workflow ID can be supplied instead.
 *
 * Pure ASCII only so Windows PowerShell 5.1 parses it reliably without a UTF-8 BOM.
 */
export function generatePowerShellWorkspaceScript(baseOrigin: string): string {
  const safeOrigin = sanitizeScriptOrigin(baseOrigin) ?? FALLBACK_ORIGIN;

  return `# PipeSpec Workspace Downloader (PowerShell)
# Served by: ${safeOrigin}${WORKSPACE_SCRIPT_PATHS.powershell}
#
# Interactive usage:
#   irm '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.powershell}' | iex
#
# Non-interactive usage:
#   & ([scriptblock]::Create((irm '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.powershell}'))) -Workspace <slug-or-id> [-Harness opencode] [-OutDir .] [-Force]
#   & ([scriptblock]::Create((irm '${safeOrigin}${WORKSPACE_SCRIPT_PATHS.powershell}'))) -Workflow <id> [-Harness opencode] [-OutDir .] [-Force]

[CmdletBinding()]
param(
    [string]$Url = $env:PIPESPEC_URL,
    [string]$Workspace = $env:PIPESPEC_WORKSPACE,
    [string]$Workflow,
    [string]$Harness = $env:PIPESPEC_HARNESS,
    [string]$OutDir = $(if ($env:PIPESPEC_DIR) { $env:PIPESPEC_DIR } else { '.' }),
    [string]$ApiKey = $env:PIPESPEC_API_KEY,
    [switch]$Force,
    [switch]$List,
    [switch]$Help
)

$ErrorActionPreference = 'Stop'

$DefaultBaseUrl = '${safeOrigin}'
$ValidHarnesses = @('auto', 'opencode', 'claude-code', 'github-copilot', 'generic')

function Show-Usage {
    @'
PipeSpec Workspace Downloader (PowerShell)

Usage:
  irm '<server-url>/scripts/download-workspace.ps1' | iex
  .\\download-workspace.ps1 [options]
  & ([scriptblock]::Create((irm '<server-url>/scripts/download-workspace.ps1'))) [options]

Parameters:
  -Url <url>              PipeSpec server URL (default: baked server URL or $env:PIPESPEC_URL)
  -Workspace <id|slug>    Select workspace by ID, slug, or name (skip workspace prompt)
  -Workflow <id>          Download a published workflow by ID instead of a workspace
  -Harness <harness>      Export harness: auto, opencode, claude-code, github-copilot, generic
  -OutDir <path>          Destination directory to unzip into (default: current directory '.')
  -ApiKey <token>         Optional API key (recommended: use $env:PIPESPEC_API_KEY instead)
  -Force                  Overwrite existing files without prompting
  -List                   List available workspaces and exit
  -Help                   Show this help message

Environment variables:
  PIPESPEC_URL            Override PipeSpec server URL
  PIPESPEC_API_KEY        Optional Bearer API key for authenticated endpoints
  PIPESPEC_WORKSPACE      Default workspace ID or slug
  PIPESPEC_HARNESS        Default export harness
  PIPESPEC_DIR            Default destination directory
'@ | Write-Host
}

if ($Help) {
    Show-Usage
    return
}

if (-not [string]::IsNullOrWhiteSpace($Workflow) -and ($PSBoundParameters.ContainsKey('Workspace') -or $List)) {
    throw '-Workflow cannot be combined with -Workspace or -List.'
}
if ($PSBoundParameters.ContainsKey('Workflow') -and [string]::IsNullOrWhiteSpace($Workflow)) {
    throw '-Workflow requires a workflow ID.'
}

if ([string]::IsNullOrWhiteSpace($Url)) {
    $BaseUrl = $DefaultBaseUrl
} else {
    $BaseUrl = $Url.Trim()
}
$BaseUrl = $BaseUrl.TrimEnd('/')

if ($BaseUrl -notmatch '^https?://') {
    throw "Invalid server URL '$BaseUrl'. Expected http:// or https:// URL."
}

# Ensure TLS 1.2 is enabled on Windows PowerShell 5.1
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
    # Ignore on platforms where ServicePointManager is managed automatically
}

$ApiHeaders = @{
    Accept = 'application/json'
}
$DownloadHeaders = @{}
if (-not [string]::IsNullOrWhiteSpace($ApiKey)) {
    $ApiHeaders['Authorization'] = "Bearer $ApiKey"
    $DownloadHeaders['Authorization'] = "Bearer $ApiKey"
}

if ([string]::IsNullOrWhiteSpace($Workflow)) {
$CollectionsUrl = "$BaseUrl/api/v1/collections"
try {
    $Response = Invoke-RestMethod -Uri $CollectionsUrl -Method Get -Headers $ApiHeaders
} catch {
    throw "Failed to fetch workspaces from $CollectionsUrl : $($_.Exception.Message)"
}

$Collections = @()
if ($null -ne $Response -and $null -ne $Response.collections) {
    $Collections = @($Response.collections)
}

if ($Collections.Count -eq 0) {
    throw "No workspaces found on $BaseUrl."
}

function Show-Workspaces {
    param([array]$Items)
    Write-Host ''
    Write-Host "Available workspaces on $BaseUrl :"
    for ($i = 0; $i -lt $Items.Count; $i++) {
        $item = $Items[$i]
        $idx = $i + 1
        $wfCount = if ($null -ne $item.workflowIds) { @($item.workflowIds).Count } else { 0 }
        $wfLabel = if ($wfCount -eq 1) { 'workflow' } else { 'workflows' }
        $pref = if (-not [string]::IsNullOrWhiteSpace($item.preferredHarness)) { $item.preferredHarness } else { 'auto' }
        Write-Host ("  {0}) {1} [{2}] ({3} {4}, default: {5})" -f $idx, $item.name, $item.slug, $wfCount, $wfLabel, $pref)
        if (-not [string]::IsNullOrWhiteSpace($item.description)) {
            Write-Host ("     {0}" -f $item.description)
        }
    }
    Write-Host ''
}

if ($List) {
    Show-Workspaces -Items $Collections
    return
}

$Selected = $null
if (-not [string]::IsNullOrWhiteSpace($Workspace)) {
    $targetLower = $Workspace.Trim().ToLowerInvariant()
    foreach ($item in $Collections) {
        $idLower = [string]$item.id
        $slugLower = [string]$item.slug
        $nameLower = [string]$item.name
        if ($idLower.ToLowerInvariant() -eq $targetLower -or
            $slugLower.ToLowerInvariant() -eq $targetLower -or
            $nameLower.ToLowerInvariant() -eq $targetLower) {
            $Selected = $item
            break
        }
    }
    if ($null -eq $Selected) {
        Show-Workspaces -Items $Collections
        throw "Workspace '$Workspace' not found."
    }
} else {
    Show-Workspaces -Items $Collections
    while ($null -eq $Selected) {
        $choice = Read-Host ("Select a workspace [1-{0}]" -f $Collections.Count)
        if ($null -eq $choice) {
            throw 'Input cancelled.'
        }
        $trimmed = $choice.Trim()
        $parsedNum = 0
        if ([int]::TryParse($trimmed, [ref]$parsedNum) -and $parsedNum -ge 1 -and $parsedNum -le $Collections.Count) {
            $Selected = $Collections[$parsedNum - 1]
        } else {
            Write-Warning ("Please enter a number between 1 and {0}." -f $Collections.Count)
        }
    }
}

$DefaultHarness = if (-not [string]::IsNullOrWhiteSpace($Selected.preferredHarness)) {
    $Selected.preferredHarness.Trim().ToLowerInvariant()
} else {
    'auto'
}
if ($ValidHarnesses -notcontains $DefaultHarness) {
    $DefaultHarness = 'auto'
}

$SelectedHarness = ''
if (-not [string]::IsNullOrWhiteSpace($Harness)) {
    $candidate = $Harness.Trim().ToLowerInvariant()
    if ($ValidHarnesses -notcontains $candidate) {
        throw "Invalid harness '$Harness'. Expected one of: $($ValidHarnesses -join ', ')."
    }
    $SelectedHarness = $candidate
} else {
    Write-Host ''
    Write-Host ("Export target harness for '{0}':" -f $Selected.name)
    $harnessMenu = @(
        @{ Num = '0'; Id = 'auto'; Label = 'Workspace recommended default' },
        @{ Num = '1'; Id = 'opencode'; Label = 'OpenCode' },
        @{ Num = '2'; Id = 'claude-code'; Label = 'Claude Code' },
        @{ Num = '3'; Id = 'github-copilot'; Label = 'GitHub Copilot' },
        @{ Num = '4'; Id = 'generic'; Label = 'Generic' }
    )
    foreach ($opt in $harnessMenu) {
        $suffix = if ($opt.Id -eq $DefaultHarness) { ' [default]' } else { '' }
        Write-Host ("  {0}) {1} ({2}){3}" -f $opt.Num, $opt.Id, $opt.Label, $suffix)
    }
    Write-Host ''
    while ([string]::IsNullOrEmpty($SelectedHarness)) {
        $hChoice = Read-Host ("Select export harness [0-4] (Enter for {0})" -f $DefaultHarness)
        if ($null -eq $hChoice) {
            throw 'Input cancelled.'
        }
        $hTrimmed = $hChoice.Trim().ToLowerInvariant()
        if ([string]::IsNullOrEmpty($hTrimmed)) {
            $SelectedHarness = $DefaultHarness
            break
        }
        switch ($hTrimmed) {
            '0' { $SelectedHarness = 'auto' }
            'auto' { $SelectedHarness = 'auto' }
            '1' { $SelectedHarness = 'opencode' }
            'opencode' { $SelectedHarness = 'opencode' }
            '2' { $SelectedHarness = 'claude-code' }
            'claude-code' { $SelectedHarness = 'claude-code' }
            '3' { $SelectedHarness = 'github-copilot' }
            'github-copilot' { $SelectedHarness = 'github-copilot' }
            '4' { $SelectedHarness = 'generic' }
            'generic' { $SelectedHarness = 'generic' }
            default {
                Write-Warning ("Invalid selection '{0}'. Enter 0-4, a harness name, or press Enter for {1}." -f $hChoice, $DefaultHarness)
            }
        }
    }
}
    $ResourceType = 'workspace'
    $ResourcePath = 'collections'
} else {
    if ($Workflow -notmatch '^[A-Za-z0-9_-]+$' -or $Workflow.Length -gt 128) {
        throw "Invalid workflow ID: $Workflow"
    }
    $Selected = @{ id = $Workflow; name = $Workflow; slug = $Workflow }
    $SelectedHarness = if ([string]::IsNullOrWhiteSpace($Harness)) { 'auto' } else { $Harness.Trim().ToLowerInvariant() }
    if ($ValidHarnesses -notcontains $SelectedHarness) {
        throw "Invalid harness '$Harness'. Expected one of: $($ValidHarnesses -join ', ')."
    }
    $ResourceType = 'workflow'
    $ResourcePath = 'workflows'
}

$EncodedId = [System.Uri]::EscapeDataString([string]$Selected.id)
$BundleUrl = "$BaseUrl/api/v1/$ResourcePath/$EncodedId/bundle?format=zip"
if ($SelectedHarness -ne 'auto') {
    $EncodedHarness = [System.Uri]::EscapeDataString($SelectedHarness)
    $BundleUrl = "$BundleUrl&harness=$EncodedHarness"
}

$TempZipPath = Join-Path ([System.IO.Path]::GetTempPath()) ("pipespec-workspace-{0}.zip" -f ([guid]::NewGuid().ToString('N')))

try {
    Write-Host ''
    Write-Host ("Downloading {0} '{1}' (harness: {2})..." -f $ResourceType, $Selected.name, $SelectedHarness)
    $iwrParams = @{
        Uri     = $BundleUrl
        OutFile = $TempZipPath
        Method  = 'Get'
    }
    if ($DownloadHeaders.Count -gt 0) {
        $iwrParams['Headers'] = $DownloadHeaders
    }
    if ($PSVersionTable.PSVersion.Major -lt 6) {
        $iwrParams['UseBasicParsing'] = $true
    }
    Invoke-WebRequest @iwrParams

    Add-Type -AssemblyName System.IO.Compression.FileSystem

    if (-not (Test-Path -LiteralPath $OutDir)) {
        New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
    }
    $DestRoot = [System.IO.Path]::GetFullPath((Resolve-Path -LiteralPath $OutDir).Path)
    $Sep = [System.IO.Path]::DirectorySeparatorChar
    $DestPrefix = if ($DestRoot.EndsWith($Sep)) { $DestRoot } else { $DestRoot + $Sep }

    $Archive = [System.IO.Compression.ZipFile]::OpenRead($TempZipPath)
    try {
        $EntriesToExtract = New-Object System.Collections.ArrayList
        $Conflicts = New-Object System.Collections.ArrayList

        foreach ($entry in $Archive.Entries) {
            $rawName = $entry.FullName
            if ([string]::IsNullOrEmpty($rawName)) { continue }
            if ($rawName.StartsWith('/') -or $rawName.StartsWith('\\') -or $rawName -match '^[A-Za-z]:') {
                throw "Refusing to extract unsafe archive path: $rawName"
            }
            $normalizedRel = $rawName -replace '[/\\\\]', $Sep
            if ($rawName.EndsWith('/') -or $rawName.EndsWith('\\')) {
                continue
            }
            $targetPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($DestRoot, $normalizedRel))
            if (-not $targetPath.StartsWith($DestPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "Refusing to extract archive entry outside destination directory: $rawName"
            }
            [void]$EntriesToExtract.Add(@{ Entry = $entry; TargetPath = $targetPath })
            if ([System.IO.File]::Exists($targetPath)) {
                [void]$Conflicts.Add($rawName)
            }
        }

        if ($Conflicts.Count -gt 0 -and -not $Force) {
            Write-Host ''
            Write-Host ("Warning: {0} existing file(s) in '{1}' will be overwritten:" -f $Conflicts.Count, $OutDir)
            $limit = [Math]::Min(5, $Conflicts.Count)
            for ($i = 0; $i -lt $limit; $i++) {
                Write-Host ("  - {0}" -f $Conflicts[$i])
            }
            if ($Conflicts.Count -gt 5) {
                Write-Host ("  ... and {0} more" -f ($Conflicts.Count - 5))
            }
            $confirm = Read-Host 'Overwrite existing files? [y/N]'
            if ($null -eq $confirm -or ($confirm.Trim().ToLowerInvariant() -ne 'y' -and $confirm.Trim().ToLowerInvariant() -ne 'yes')) {
                Write-Host 'Aborted without modifying existing files.'
                return
            }
        }

        Write-Host ("Extracting {0} file(s) into '{1}'..." -f $EntriesToExtract.Count, $OutDir)
        foreach ($item in $EntriesToExtract) {
            $parentDir = [System.IO.Path]::GetDirectoryName($item.TargetPath)
            if (-not [string]::IsNullOrEmpty($parentDir) -and -not (Test-Path -LiteralPath $parentDir)) {
                [void][System.IO.Directory]::CreateDirectory($parentDir)
            }
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($item.Entry, $item.TargetPath, $true)
        }
    } finally {
        $Archive.Dispose()
    }

    Write-Host ("Done! Extracted {0} '{1}' ({2}) into '{3}'." -f $ResourceType, $Selected.name, $Selected.slug, $OutDir)
} finally {
    if (Test-Path -LiteralPath $TempZipPath) {
        Remove-Item -LiteralPath $TempZipPath -Force -ErrorAction SilentlyContinue
    }
}
`;
}
