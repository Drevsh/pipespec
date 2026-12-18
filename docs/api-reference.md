# REST API, Authentication & Synchronizer Protocol

PipeSpec exposes a versioned REST API under `/api/v1/*` for both the browser editor and external automation/synchronizer services. All endpoints return JSON unless streaming a compiled `.zip` bundle or raw binary file bytes.

Unknown `/api/*` paths return HTTP `404` JSON (`{ "error": "API endpoint not found." }`) rather than falling through to SPA HTML.

---

## Authentication & Authorization Model

### Credential Types

PipeSpec accepts two Bearer token types in the `Authorization: Bearer <token>` header:

1. **Admin Session Token** (Browser SPA)
   - Obtained from `POST /api/auth/login` with JSON `{ "username": "admin", "password": "<configured password>" }`.
   - Random opaque token, verified against its SHA-256 hash in PostgreSQL; expires after 12 hours.
   - Grants `['read:catalog', 'write:catalog']` as the sole `admin` user. No registration or Google sign-in is available.
   - An HttpOnly, SameSite=Strict cookie (Secure in production) allows `GET /api/auth/session` to restore `{ user, token }`. Login and restoration responses use `Cache-Control: no-store`; `POST /api/auth/logout` revokes the session and clears the cookie.
2. **Scoped Personal API Key** (External Synchronizers & CI/CD)
   - Format: `ps_live_<32-char base64url>` (prefix `ps_live_`).
   - Verified via SHA-256 hash lookup + constant-time `crypto.timingSafeEqual`.
   - Checked against `revoked_at` and `expires_at`; updates `last_used_at` asynchronously.
   - Supports two scopes:
     - `read:catalog` — read & sync endpoints (also validates active keys on public endpoints).
     - `write:catalog` — full read + write access (implicitly grants `read:catalog`).
   - **Cannot manage API keys:** `/api/v1/api-keys` enforces `sessionOnly: true` (`403` if called with an API key).

### Middleware Modes

| Middleware | Behavior |
| --- | --- |
| `verifyOptionalReadAuth` | Allows anonymous public reads. If an `Authorization` header is supplied, it is strictly validated (revoked/expired/malformed credentials return `401`; missing `read:catalog` scope returns `403`). |
| `requireAuth` / `requirePrincipal({ scope: 'write:catalog' })` | Requires a valid admin session or `write:catalog` API key. Returns `401` if missing/invalid, `403` if insufficient scope. |
| `requirePrincipal({ sessionOnly: true })` | Requires an active admin session. Rejects API keys with `403`. |

### Ownership & Write Rules

- **Create**: Any authenticated principal with `write:catalog` can create resources (`owner_id = principal.uid`).
- **Update / Delete**: Enforced server-side by matching `existing.ownerId === principal.uid`. Attempting to mutate another contributor's resource returns `403 Forbidden`.
- **Exception — Skill Catalogs**: Any authenticated contributor can register or remove shared HTTP skill catalog URLs.

---

## Endpoint Summary

| Group | Method & Path | Auth | Purpose |
| --- | --- | --- | --- |
| **Catalog** | `GET /api/v1/catalog` | Optional | Full catalog snapshot (definitions, MCP servers, binary files, workflows, collections, skill catalogs, revision) |
| **Sync** | `GET /api/v1/sync/manifest` | Optional | Lightweight revision + resource hashes with `ETag` / `304 Not Modified` |
| **Sync** | `GET /api/v1/sync/changes` | Optional | Incremental `sync_events` delta since a given revision |
| **Definitions** | `GET /api/v1/definitions` | Optional | List definitions (`?kind=`, `?updatedAfter=`) |
| **Definitions** | `GET /api/v1/definitions/:id` | Optional | Fetch single definition |
| **Definitions** | `POST /api/v1/definitions` | Write | Create or upsert a definition |
| **Definitions** | `PUT /api/v1/definitions/:id` | Write (owner) | Update a definition by ID |
| **Definitions** | `POST /api/v1/definitions/batch` | Write | Upsert multiple definitions in one request |
| **Definitions** | `POST /api/v1/definitions/import-catalog-skills` | Write | Import discovered external catalog skills (skips conflicting IDs owned by others) |
| **Definitions** | `DELETE /api/v1/definitions/:id` | Write (owner) | Delete a definition |
| **MCP Servers** | `GET /api/v1/mcp-servers` | Optional | List MCP server configurations |
| **MCP Servers** | `GET /api/v1/mcp-servers/:id` | Optional | Fetch single MCP server |
| **MCP Servers** | `POST /api/v1/mcp-servers` | Write | Create or upsert an MCP server |
| **MCP Servers** | `PUT /api/v1/mcp-servers/:id` | Write (owner) | Update an MCP server by ID |
| **MCP Servers** | `DELETE /api/v1/mcp-servers/:id` | Write (owner) | Delete an MCP server |
| **Workflows** | `GET /api/v1/workflows` | Optional | List published workflows |
| **Workflows** | `GET /api/v1/workflows/:id` | Optional | Fetch single workflow |
| **Workflows** | `GET /api/v1/workflows/:id/bundle` | Optional | Compile workflow to harness bundle (`format=json\|zip`, `harness=`) |
| **Workflows** | `POST /api/v1/workflows` | Write | Create or publish a workflow |
| **Workflows** | `PUT /api/v1/workflows/:id` | Write (owner) | Update a workflow by ID |
| **Workflows** | `DELETE /api/v1/workflows/:id` | Write (owner) | Delete a workflow |
| **Workspaces** | `GET /api/v1/collections` | Optional | List Workspaces (`workflow_collections`) |
| **Workspaces** | `GET /api/v1/collections/:id` | Optional | Fetch single Workspace by ID or slug |
| **Workspaces** | `GET /api/v1/collections/:id/bundle` | Optional | Compile multi-workflow Workspace bundle (`format=json\|zip`, `harness=`) |
| **Workspaces** | `POST /api/v1/collections` | Write | Create a Workspace |
| **Workspaces** | `PUT /api/v1/collections/:id` | Write (owner) | Update a Workspace |
| **Workspaces** | `DELETE /api/v1/collections/:id` | Write (owner) | Delete a Workspace |
| **Skill Catalogs** | `GET /api/v1/skill-catalogs` | Optional | List registered HTTP skill catalog URLs |
| **Skill Catalogs** | `POST /api/v1/skill-catalogs` | Write | Register a skill catalog URL |
| **Skill Catalogs** | `DELETE /api/v1/skill-catalogs/:id` | Write | Remove a skill catalog URL |
| **Binary Files** | `GET /api/v1/binary-files` *(alias `/api/binary-files`)* | Optional | List binary file metadata (no bytea content) |
| **Binary Files** | `GET /api/v1/binary-files/:id/content` | Optional | Download raw binary bytes (sandboxed attachment headers) |
| **Binary Files** | `POST /api/v1/binary-files` | Write | Multipart upload (`file` field, max 10 MB) |
| **Binary Files** | `PUT /api/v1/binary-files/:id` | Write (owner) | Multipart replace stored binary bytes (`file` field, max 10 MB) + optional `name`, `description`, `mimeType`, `tags` |
| **Binary Files** | `PATCH /api/v1/binary-files/:id` | Write (owner) | Update `name`, `description`, `tags` |
| **Binary Files** | `DELETE /api/v1/binary-files/:id` | Write (owner) | Delete binary file |
| **API Keys** | `GET /api/v1/api-keys` | Admin Session | List admin's API keys (metadata only) |
| **API Keys** | `POST /api/v1/api-keys` | Admin Session | Mint a new scoped API key (returns secret once) |
| **API Keys** | `DELETE /api/v1/api-keys/:id` | Admin Session | Revoke an API key |
| **CLI Scripts** | `GET /scripts/download-workspace.sh` *(alias `/api/v1/scripts/download-workspace.sh`)* | Public | Served interactive Bash script to select, download, and unzip a Workspace (`?download=1` for attachment) |
| **CLI Scripts** | `GET /scripts/download-workspace.ps1` *(alias `/api/v1/scripts/download-workspace.ps1`)* | Public | Served interactive PowerShell (5.1+ / 7+) script to select, download, and unzip a Workspace (`?download=1` for attachment) |
| **Dev Mock** | `GET /api/demo-skill-catalog/*` | Dev Only | Local CORS-enabled mock HTTP skill catalog (`NODE_ENV !== 'production'`) |

---

## Detailed Endpoint Reference

### Catalog & Synchronization

#### `GET /api/v1/catalog`
Returns the entire shared catalog in one request, along with the current revision.

- **Response Headers**: `X-PipeSpec-Revision: <number>`
- **Response `200 OK`**:
  ```json
  {
    "revision": 42,
    "generatedAt": "2026-12-14T08:00:00.000Z",
    "definitions": [ { "id": "...", "kind": "station", "ownerId": "...", "contentHash": "...", "..." : "..." } ],
    "mcpServers": [ { "id": "...", "key": "github", "ownerId": "...", "..." : "..." } ],
    "binaryFiles": [ { "id": "...", "filename": "arch.pdf", "downloadUrl": "/api/binary-files/.../content" } ],
    "workflows": [ { "id": "...", "updatedAt": "...", "ownerId": "...", "state": { "workflow": {}, "stations": [], "edges": [], "canvasAnnotations": { "phaseFrames": [], "stickyNotes": [] } } } ],
    "collections": [ { "id": "...", "name": "...", "slug": "...", "workflowIds": [], "extraAgentIds": [], "extraSkillIds": [], "extraMcpServerIds": [], "fileIds": [] } ],
    "skillCatalogs": [ { "id": "...", "url": "https://..." } ]
  }
  ```

#### `GET /api/v1/sync/manifest`
Lightweight manifest for cheap polling. Computes a weak/strong `ETag` from the latest `revision` and resource hashes.

- **Request Header (optional)**: `If-None-Match: "<etag>"`
- **Response Headers**: `ETag`, `Cache-Control: no-cache`, `X-PipeSpec-Revision`
- **Response `304 Not Modified`**: Returned with empty body when `If-None-Match` matches the current ETag.
- **Response `200 OK`**:
  ```json
  {
    "revision": 42,
    "etag": "\"rev-42-...\"",
    "generatedAt": "2026-12-14T08:00:00.000Z",
    "resources": {
      "definitions": [ { "id": "...", "kind": "agent", "contentHash": "...", "updatedAt": "..." } ],
      "mcpServers": [ { "id": "...", "contentHash": "...", "updatedAt": "..." } ],
      "workflows": [ { "id": "...", "slug": "...", "contentHash": "...", "updatedAt": "..." } ],
      "collections": [ { "id": "...", "slug": "...", "contentHash": "...", "updatedAt": "..." } ],
      "binaryFiles": [ { "id": "...", "filename": "...", "contentHash": "...", "updatedAt": "..." } ],
      "skillCatalogs": [ { "id": "...", "url": "...", "updatedAt": "..." } ]
    }
  }
  ```

#### `GET /api/v1/sync/changes`
Returns an ordered page of `sync_events` occurring strictly after `sinceRevision`.

- **Query Parameters**:
  - `sinceRevision` (integer, default `0`) — last revision processed by the client.
  - `limit` (integer, `1..500`, default `200`) — maximum events returned.
- **Response `200 OK`**:
  ```json
  {
    "sinceRevision": 40,
    "latestRevision": 42,
    "hasMore": false,
    "changes": [
      {
        "revision": 41,
        "resourceType": "workflow",
        "resourceId": "wf-abc123",
        "action": "upsert",
        "contentHash": "9f86d0...",
        "occurredAt": "2026-12-14T07:55:12.000Z"
      },
      {
        "revision": 42,
        "resourceType": "definition",
        "resourceId": "skill-old",
        "action": "delete",
        "contentHash": null,
        "occurredAt": "2026-12-14T07:59:01.000Z"
      }
    ]
  }
  ```

---

### Definitions (`/api/v1/definitions`)

- **`GET /api/v1/definitions`** — Supports optional `?kind=station|agent|skill|workflow` and `?updatedAfter=<ISO-8601>` filters.
- **`GET /api/v1/definitions/:id`** — Returns `{ "definition": { ... } }` or `404`.
- **`POST /api/v1/definitions`** — Body: `{ "definition": MarkdownDefinition }` (or fields at top level). Validates via `serializeDefinition` (including sanitized `attachedFiles` links on `kind: 'skill'` definitions) and upserts (rejects with `403` if an existing ID belongs to another user). Returns `201 Created` (or `200 OK`) with `{ "definition", "revision" }`.
- **`PUT /api/v1/definitions/:id`** — Owner-only update (supports updating `attachedFiles` on skills). Returns `{ "definition", "revision" }`.
- **`POST /api/v1/definitions/batch`** — Body: `{ "definitions": MarkdownDefinition[] }`. Upserts all definitions owned by the caller in a single batch.
- **`POST /api/v1/definitions/import-catalog-skills`** — Body: `{ "definitions": MarkdownDefinition[], "files": CatalogFileUpload[] }`. Each upload has `{ "id", "skillId", "path", "mimeType", "contentBase64" }` and must match a skill's `attachedFiles` entry (`binaryFileId` and `relativePath`). Imports skills and supporting bytes atomically, returning `{ "saved": [...skills], "skipped": [...conflictingNames], "files": [...savedFileMetadata], "revision" }`. Conflicting non-skill or foreign-owned definitions are skipped without saving their files. Reimports replace bytes under stable IDs. Limits: 200 skills, 50 attachments per skill, 200 supporting files, 10 MB per file, 20 MB decoded content overall, and a 30 MB JSON request body. Missing or unmatched uploads return `400`; file contents are never fetched server-side.
- **`DELETE /api/v1/definitions/:id`** — Owner-only delete. Returns `{ "deleted": true, "id", "revision" }`.

---

### MCP Servers (`/api/v1/mcp-servers`)

- **`GET /api/v1/mcp-servers`** / **`GET /api/v1/mcp-servers/:id`** — List or fetch dual-format MCP server configs.
- **`POST /api/v1/mcp-servers`** / **`PUT /api/v1/mcp-servers/:id`** — Create or owner-only update. Validates JSON snippets and key pattern (`/^[a-zA-Z0-9_.-]+$/`).
- **`DELETE /api/v1/mcp-servers/:id`** — Owner-only delete.

---

### Workflows & Compiled Bundles (`/api/v1/workflows`)

- **`GET /api/v1/workflows`** / **`GET /api/v1/workflows/:id`** — List or fetch published workflows.
- **`POST /api/v1/workflows`** / **`PUT /api/v1/workflows/:id`** / **`DELETE /api/v1/workflows/:id`** — Create, owner-only update, or delete a workflow record.
- **`GET /api/v1/workflows/:id/bundle`** — Compiles a published workflow on the server into a ready-to-deploy harness bundle!
  - **Query Parameters**:
    - `harness`: `'opencode' | 'github-copilot' | 'claude-code' | 'generic'` (defaults to the workflow's `targetHarness` mapped preset).
    - `format`: `'json'` (default) or `'zip'`.
    - `resolveVariables`: `'true' | 'false'` (optional variable substitution in generated `WORKFLOW.md`).
  - **`format=json` response**:
    ```json
    {
      "workflowId": "wf-...",
      "slug": "feature-delivery",
      "harness": "opencode",
      "revision": 42,
      "files": [
        { "path": "WORKFLOW.md", "content": "...", "description": "..." },
        { "path": "agents/architect.md", "content": "...", "description": "..." },
        { "path": "opencode.json", "content": "...", "description": "..." },
        { "path": "files/spec.pdf", "content": "", "binaryFileId": "bf-...", "downloadUrl": "/api/binary-files/bf-.../content", "sizeBytes": 12400 }
      ]
    }
    ```
  - **`format=zip` response**: Binary `application/zip` stream with `Content-Disposition: attachment; filename="<slug>-<harness>.zip"` containing all generated Markdown/JSON files **plus** raw bytes of referenced PostgreSQL binary files embedded under `files/<filename>` and any skill-attached binary files nested inside each skill's folder (e.g. `.opencode/skills/<slug>/<relativePath>`). Returns `409 Conflict` if a referenced binary file is missing from PostgreSQL.

---

### Workspaces / Collections (`/api/v1/collections`)

> **Naming Note:** Workspaces are exposed under `/api/v1/collections` for backwards compatibility with existing synchronizers and `?collection=<slug>` URLs.

- **`GET /api/v1/collections`** — List all Workspaces.
- **`GET /api/v1/collections/:id`** — Fetch a Workspace by ID **or** slug.
- **`POST /api/v1/collections`** / **`PUT /api/v1/collections/:id`** / **`DELETE /api/v1/collections/:id`** — Create, owner-only update, or delete a Workspace. Supports `workflowIds`, `extraMcpServerIds`, `extraSkillIds`, `extraAgentIds`, `fileIds`, and `preferredHarness`. Empty and resource-only Workspaces are valid.
- **`GET /api/v1/collections/:id/bundle`** — Compiles an entire Workspace (all member workflows plus global Workspace agents, skills, MCP servers, and files) into a unified multi-workflow repository bundle.
  - **Query Parameters**: `harness` (`'opencode' | 'github-copilot' | 'claude-code' | 'generic'`; defaults to `collection.preferredHarness` or auto-detected), `format` (`'json' | 'zip'`).
  - **Validation**: Returns `409 Conflict` with `{ "error": "...", "missing": { ... } }` if any referenced workflow, agent, skill, MCP server, or binary file has been deleted or is unavailable.
  - **ZIP output**: For multiple workflows, embeds specifications under `workflows/<slug>.md`, shared definitions and files, merged MCP configs, and root `WORKFLOW.md` + `pipelines.json`. A single workflow uses root `WORKFLOW.md` + `pipeline.json`. OpenCode and Claude Code exports include workflow command files under `.opencode/commands/` and `.claude/commands/`; GitHub Copilot exports include one discoverable workflow skill per workflow under `.github/skills/<workflow-id>/SKILL.md`.

---

### Binary Files (`/api/v1/binary-files` & `/api/binary-files`)

Both `/api/v1/binary-files` and the legacy alias `/api/binary-files` mount the same router (`src/server/binaryFileRoutes.ts`):

- **`GET /`** — Lists all binary file metadata (omits `bytea` content).
- **`GET /:id/content`** — Streams raw file bytes with security-hardened headers:
  - `Content-Disposition: attachment; filename="..."`
  - `X-Content-Type-Options: nosniff`
  - `Content-Security-Policy: sandbox`
  - `Cache-Control: public, no-cache`
- **`POST /`** *(Write)* — `multipart/form-data` upload with field `file` (max **10 MB**, enforced by `multer`, returns `413` if exceeded) and optional text fields `name`, `description`, `mimeType`, `tags` (JSON array or comma-separated). Records a `binary_file` `upsert` sync event.
- **`PUT /:id`** *(Owner only)* — `multipart/form-data` in-place replacement with field `file` (max **10 MB**, returns `413` if exceeded) and optional text fields `name`, `description`, `mimeType`, `tags` (omitted fields preserve existing metadata). Updates stored bytes, filename, size, MIME type, and `updated_at` while preserving `id` so existing workflow, station, skill, and Workspace references stay intact, and records a `binary_file` `upsert` sync event.
- **`PATCH /:id`** *(Owner only)* — JSON body `{ "name", "description", "tags" }` (max 64 KB).
- **`DELETE /:id`** *(Owner only)* — Removes the row and records a `binary_file` `delete` sync event.

---

### Skill Catalogs (`/api/v1/skill-catalogs`)

- **`GET /api/v1/skill-catalogs`** — Returns `{ "skillCatalogs": [...] }`.
- **`POST /api/v1/skill-catalogs`** *(Write)* — Body: `{ "url": "https://..." }`. Validates HTTPS (or `http://localhost` / `http://127.0.0.1` for local dev).
- **`DELETE /api/v1/skill-catalogs/:id`** *(Write)* — Removes a registered skill catalog.

---

### Personal API Keys (`/api/v1/api-keys`) - Admin Session Only

All routes require an active admin session (`API keys return 403`). Maximum **25 active keys per user**.

- **`GET /api/v1/api-keys`** — Lists the caller's API keys (metadata only: `id`, `name`, `keyPrefix`, `scopes`, `expiresAt`, `lastUsedAt`, `revokedAt`, `createdAt`).
- **`POST /api/v1/api-keys`** — Body:
  ```json
  {
    "name": "CI Repo Synchronizer",
    "scopes": ["read:catalog"],
    "expiresInDays": 90
  }
  ```
  Returns `201 Created` with `{ "apiKey": { ... }, "secret": "ps_live_..." }`. **The `secret` is shown once and cannot be retrieved again.**
- **`DELETE /api/v1/api-keys/:id`** — Soft-revokes the key (`revokedAt = now()`).

---

### Served CLI Workspace Downloader Scripts (`/scripts/*` & `/api/v1/scripts/*`)

PipeSpec serves ready-to-run **Bash** and **PowerShell** scripts with the server's validated origin URL pre-configured:

- **`GET /scripts/download-workspace.sh`** (`text/x-shellscript; charset=utf-8`, alias `/api/v1/scripts/download-workspace.sh`)
- **`GET /scripts/download-workspace.ps1`** (`text/plain; charset=utf-8`, alias `/api/v1/scripts/download-workspace.ps1`)
- Append `?download=1` to receive `Content-Disposition: attachment` for saving the script locally.

Both scripts query `GET /api/v1/collections`, interactively prompt the user to select a Workspace and export target harness (pre-selecting the Workspace's preferred harness), download `/api/v1/collections/:id/bundle?format=zip`, validate archive entries against path traversal, prompt before overwriting existing files, and unzip directly into the current directory (or `--dir` / `-OutDir`).

Use `--workflow <id>` or `-Workflow <id>` instead to download and extract a published single workflow via `/api/v1/workflows/:id/bundle?format=zip`, without fetching the Workspace list. The harness defaults to the workflow's server-selected default if omitted. `--workflow` / `-Workflow` cannot be combined with an explicit Workspace selection or list mode. The same conflict prompts, extraction checks, API key, destination, and force options apply.

Optional CLI flags and environment variables (`PIPESPEC_URL`, `PIPESPEC_API_KEY`, `PIPESPEC_WORKSPACE`, `PIPESPEC_HARNESS`, `PIPESPEC_DIR`) allow non-interactive use in CI/CD:

```bash
# Interactive (Bash)
curl -fsSL 'https://your-pipespec-host/scripts/download-workspace.sh' | bash

# Non-interactive (Bash)
curl -fsSL 'https://your-pipespec-host/scripts/download-workspace.sh' | bash -s -- \
  --workspace platform-engineering --harness opencode --force

# Published workflow (Bash)
(set -o pipefail; curl -fsSL 'https://your-pipespec-host/scripts/download-workspace.sh' | bash -s -- \
  --workflow wf-123 --harness opencode --force)
```

```powershell
# Interactive (PowerShell 5.1+ / 7+)
irm 'https://your-pipespec-host/scripts/download-workspace.ps1' | iex

# Non-interactive (PowerShell)
& ([scriptblock]::Create((irm 'https://your-pipespec-host/scripts/download-workspace.ps1'))) `
  -Workspace platform-engineering -Harness opencode -Force

# Published workflow (PowerShell)
& ([scriptblock]::Create((irm -UseBasicParsing -ErrorAction Stop 'https://your-pipespec-host/scripts/download-workspace.ps1'))) `
  -Workflow wf-123 -Harness opencode -Force
```

---

### Dev-Only Demo Skill Catalog (`/api/demo-skill-catalog/`)

Mounted only when `NODE_ENV !== 'production'`. Serves CORS-enabled mock endpoints (`GET /api/demo-skill-catalog/` returning a catalog JSON/HTML index and individual `SKILL.md` files) so developers can test the **Settings → Skills Catalog** workflow without external network access.

---

## External Synchronizer Integration Guide

To build a lightweight daemon or GitHub Action that pulls PipeSpec updates into a local repository:

### 1. Poll the Manifest with `ETag`

```bash
curl -i -H "Authorization: Bearer $PIPESPEC_API_KEY" \
     -H 'If-None-Match: "rev-42-..."' \
     https://your-pipespec-host/api/v1/sync/manifest
```

- If HTTP **`304 Not Modified`**: nothing changed; sleep until the next poll interval.
- If HTTP **`200 OK`**: store the new `ETag` and compare `revision` against your saved `lastRevision`.

### 2. Inspect Delta Events (Optional)

```bash
curl -s -H "Authorization: Bearer $PIPESPEC_API_KEY" \
     "https://your-pipespec-host/api/v1/sync/changes?sinceRevision=$LAST_REVISION"
```

Check whether your target workflow or Workspace (or any definition/MCP/binary file) changed.

### 3. Pull the Compiled Bundle (ZIP or JSON)

```bash
# Pull a compiled Workspace ZIP for OpenCode
curl -fL -H "Authorization: Bearer $PIPESPEC_API_KEY" \
     "https://your-pipespec-host/api/v1/collections/platform-engineering/bundle?harness=opencode&format=zip" \
     -o workspace-bundle.zip

# Or pull a single workflow bundle as JSON
curl -s -H "Authorization: Bearer $PIPESPEC_API_KEY" \
     "https://your-pipespec-host/api/v1/workflows/wf-123/bundle?harness=claude-code&format=json"
```

Extract the ZIP atomically into your target repository or workspace directory, then persist `latestRevision` and `etag` locally.

---

## Navigation

- Previous: [Data Types, Persistence & Database Schema](./data-types-and-schema.md)
- Next: [Capabilities, Compilation & Validation Engine](./capabilities.md)
- [Documentation Plan](./PLAN.md)
