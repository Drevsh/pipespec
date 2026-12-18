# Data Types, Persistence & Database Schema

PipeSpec uses a unified TypeScript domain model (`src/types/pipeline.ts`) shared across the browser editor, compilation engine, and Express API, backed by **10 PostgreSQL tables** (`src/db/schema.ts`) and lightweight browser-local `localStorage` persistence for unsaved drafts and UI preferences.

---

## Core TypeScript Domain Types (`src/types/pipeline.ts`)

### Resource & Harness Enums

| Type | Allowed Values | Purpose |
| --- | --- | --- |
| `DefinitionKind` | `'station' \| 'agent' \| 'skill' \| 'workflow'` | Categorizes Markdown library files. `'workflow'` represents reusable **Workflow Policies** (governance rules, coding standards, security constraints). |
| `WorkflowHarness` | `'opencode' \| 'github-claude'` | Authoring compatibility target for a workflow. Filters compatible agents, skills, and MCP server configs in the editor. |
| `ExportHarnessPreset` | `'generic' \| 'opencode' \| 'claude-code' \| 'github-copilot'` | Output repository layout target when compiling a `WORKFLOW.md` or ZIP bundle. |
| `CollectionHarnessPreference` | `'auto' \| ExportHarnessPreset` | Preferred harness for exporting a Workspace (`'auto'` infers from member workflows). |
| `EdgeConditionType` | `'default' \| 'on-pass' \| 'on-fail' \| 'retry'` | Controls conditional routing along a directed pipeline edge. |
| `NetworkProtocol` | `'http' \| 'https' \| 'tcp' \| 'udp'` | Protocol allowed in an advisory air-gapped network destination rule. |

---

### `MarkdownDefinition` & `SkillAttachedFile`

Represents a reusable Station, AI Agent, Skill, or Workflow Policy stored in the shared catalog. Skills (`kind: 'skill'`) may optionally attach up to **50** shared binary files via `attachedFiles`, preserving relative subfolders inside the exported skill directory.

```ts
export interface SkillAttachedFile {
  binaryFileId: string;          // References BinaryFileAsset.id in binary_files
  relativePath?: string;         // Optional sanitized POSIX path inside skill folder (e.g. 'scripts/check.py')
}

export interface MarkdownDefinition {
  id: string;
  kind: DefinitionKind;          // 'station' | 'agent' | 'skill' | 'workflow'
  name: string;                  // Human-readable title
  filename: string;              // e.g. 'plan-station.md', 'reviewer.md', 'SKILL.md'
  description: string;
  content: string;               // Full Markdown (including YAML frontmatter)
  tags: string[];
  inputs?: string[];             // Station-only artifact contracts (e.g. ['docs/spec.md'])
  outputs?: string[];            // Station-only artifact contracts (e.g. ['src/**'])
  mandatory?: boolean;           // Policy-only ('workflow' kind): auto-attached to all workflows
  attachedFiles?: SkillAttachedFile[]; // Skill-only ('skill' kind): dynamically linked binary files
}
```

### `BinaryFileAsset`

Metadata record for a binary or non-Markdown reference file stored in PostgreSQL (`bytea`, max 10 MB).

```ts
export interface BinaryFileAsset {
  id: string;
  name: string;                  // Display label
  filename: string;              // Sanitized filename (used under files/<filename> in exports)
  description: string;
  mimeType: string;              // e.g. 'application/pdf', 'image/png'
  sizeBytes: number;             // <= 10 * 1024 * 1024 (10 MB)
  storagePath: string;           // Reference path (e.g. 'binary-files/<id>/<filename>')
  downloadUrl: string;           // Relative API endpoint ('/api/binary-files/<id>/content')
  tags: string[];
  updatedAt?: string;            // ISO-8601 timestamp
}
```

### `McpServerConfig`

Dual-format Model Context Protocol (MCP) server definition supporting both OpenCode (`opencode.json`) and GitHub Copilot / VS Code / Claude Code (`.vscode/mcp.json`, `.mcp.json`).

```ts
export interface McpServerConfig {
  id: string;
  key: string;                   // JSON object key (pattern: /^[a-zA-Z0-9_.-]+$/)
  name: string;
  description: string;
  opencodeJson?: string;         // JSON snippet for OpenCode ("mcp" block)
  githubJson?: string;           // JSON snippet for GitHub Copilot / VS Code / Claude Code
  tags?: string[];
  transport?: 'stdio' | 'http'; // Legacy structured configuration
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  oauth?: boolean;
  disabled?: boolean;
}
```

### `CanvasStation` & `PipelineEdge`

Graph nodes and directed edges rendered on the visual pipeline canvas.

```ts
export interface CanvasStation {
  id: string;
  definitionId: string;          // References MarkdownDefinition (kind: 'station')
  label: string;                 // Instance display name on canvas
  x: number;
  y: number;
  width?: number;                // Optional custom width (resized on canvas)
  agentIds: string[];            // Station-scoped AI Agents
  skillIds: string[];            // Station-scoped Skills
  binaryFileIds?: string[];      // Station-scoped Binary/Reference files
  notes?: string;                // Station-specific runtime override notes
  optional?: boolean;            // Skippable if not applicable; failure is never treated as skip
}

export interface PipelineEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;                // Optional handoff condition or artifact label
  conditionType?: EdgeConditionType; // 'default' | 'on-pass' | 'on-fail' | 'retry'
  maxRetries?: number;           // Retry limit
  requiresApproval?: boolean;    // Human-in-the-loop approval gate before target station
  approvalPrompt?: string;       // Optional prompt shown at the approval gate
}

export interface CanvasPhaseFrame {
  id: string;
  label: string;
  stationIds: string[];          // Existing canvas stations; bounds follow their positions
}

export interface CanvasStickyNote {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface CanvasAnnotations {
  phaseFrames: CanvasPhaseFrame[];
  stickyNotes: CanvasStickyNote[];
}
```

`CanvasAnnotations` is visual-only metadata. It is persisted and included in editable `pipeline.json`/workspace backups, but is not part of generated execution Markdown.

### `WorkflowConfig`, `WorkflowVariable` & `WorkflowNetworkPolicy`

```ts
export interface WorkflowVariable {
  id: string;
  key: string;                   // Referenced in Markdown via {{key}}
  defaultValue: string;
  description?: string;
}

export interface NetworkDestination {
  host: string;
  port?: number;
  protocol: 'http' | 'https' | 'tcp' | 'udp';
  operations: string[];          // e.g. ['GET', 'POST'] | ['CONNECT'] | ['SEND']
  path?: string;                 // Exact path for http/https (e.g. '/v1/packages')
}

export interface WorkflowNetworkPolicy {
  enabled: boolean;              // true = deny-by-default air-gap posture
  destinations: NetworkDestination[]; // Max 50 entries
}

export interface WorkflowConfig {
  title: string;
  slug: string;
  description: string;
  executionNotes: string;
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  globalBinaryFileIds?: string[];
  mcpServerIds?: string[];
  workflowTemplateId: string | null;    // Legacy single-policy field (kept for compatibility)
  workflowPolicyIds?: string[];         // Preferred multi-policy list (includes mandatory policies)
  inlineDefinitions: boolean;           // Inline station/agent/skill bodies into WORKFLOW.md
  variables?: WorkflowVariable[];
  networkPolicy?: WorkflowNetworkPolicy;
}
```

### `PipelineState`, `SavedWorkflowRecord` & `Workspace`

```ts
export interface PipelineState {
  workflow: WorkflowConfig;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
}

export interface SavedWorkflowRecord {
  id: string;
  updatedAt: string;
  state: PipelineState;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  workflowIds: string[];         // Member workflows (may be empty for resource-only workspaces)
  extraMcpServerIds?: string[];  // Global workspace MCP servers
  extraSkillIds?: string[];      // Global workspace Skills
  extraAgentIds?: string[];      // Global workspace AI Agents
  fileIds?: string[];            // Global workspace Binary/Reference files
  preferredHarness: CollectionHarnessPreference;
  updatedAt: string;
}

// Backwards-compatible alias used across older modules and API routes
export type WorkflowCollection = Workspace;
```

### Export Types

```ts
export interface ExportFileEntry {
  path: string;                  // Relative path inside exported ZIP / repo
  content: string;               // UTF-8 text content (empty for binary entries)
  category: 'workflow' | 'station' | 'agent' | 'skill' | 'config' | 'asset';
  sizeBytes: number;
  isBinary?: boolean;
  binaryFileId?: string;         // Present for binary files downloaded/embedded from DB
  description?: string;
  storagePath?: string;
  downloadUrl?: string;
  mimeType?: string;
}
```

---

## Validation Limits & Canonical Hashing

Wire payloads passed through `src/utils/catalogSerializer.ts` (a pure validator/serializer for PostgreSQL REST API responses and backup JSON) enforce strict volumetric limits:

| Limit Constant | Value | Applies To |
| --- | --- | --- |
| `idPattern` | `/^[a-zA-Z0-9_-]+$/` | Resource IDs (`maxIdLength`: `128`) |
| `mcpKeyPattern` | `/^[a-zA-Z0-9_.-]+$/` | MCP server JSON keys |
| `maxNameLength` / `maxFilenameLength` | `200` chars | Names, titles, filenames |
| `maxDescriptionLength` | `2,000` chars | Resource descriptions |
| `maxExecutionNotesLength` | `20,000` chars | Workflow execution notes |
| `maxContentLength` | `100,000` chars | Markdown definition body |
| `maxMcpJsonLength` | `50,000` chars | `opencodeJson` / `githubJson` |
| `maxTags` / `maxTagLength` | `30` / `200` chars | Tag lists |
| `maxInputsOutputs` | `50` | Station artifact inputs & outputs |
| `maxAssignedIds` | `100` | Assigned agents, skills, files, MCPs, policies |
| `maxVariables` | `100` | Workflow variables |
| `maxStations` / `maxEdges` | `200` / `400` | Pipeline graph size |
| `MAX_NETWORK_DESTINATIONS` | `50` | Network allowlist destinations |
| `MAX_BINARY_FILE_BYTES` | `10,485,760` (10 MB) | Individual uploaded binary files |
| `MAX_SKILL_ATTACHED_FILES` | `50` | Attached binary files per Skill definition |
| `MAX_SKILL_RELATIVE_PATH_LENGTH` | `240` chars | Normalized relative POSIX path inside a skill folder |
| `MAX_SKILL_PACKAGE_TOTAL_BYTES` | `52,428,800` (50 MB) | Total uncompressed byte budget for a packaged Skill `.zip` upload |
| `MAX_CANVAS_PHASE_FRAMES` / `MAX_CANVAS_STICKY_NOTES` | `100` / `100` | Visual-only phase frames and sticky notes per workflow |
| `MAX_CANVAS_PHASE_FRAME_MEMBERS` | `200` | Stations grouped in a single phase frame |
| `MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH` / `MAX_CANVAS_STICKY_NOTE_LENGTH` | `200` / `1,000` chars | Phase frame labels and sticky note body text |

Every mutable catalog entity (`definitions`, `mcp_servers`, `workflows`, `workflow_collections`) stores a deterministic SHA-256 `content_hash` computed over its canonicalized JSON payload in `src/db/catalog.ts`. This hash drives sync change detection, ETag generation, and no-op update suppression.

---

## PostgreSQL Database Schema (`src/db/schema.ts`)

All shared data is stored in PostgreSQL (Cloud SQL) using Drizzle ORM. All resource tables reference `users.uid` with `ON DELETE CASCADE`.

### Entity Relationship Overview

```text
users (id PK, uid unique, admin only)
  ├──< auth_sessions        (token_hash PK, expires_at)
  ├──< definitions          (id PK, kind, content, inputs, outputs, mandatory, attached_files, content_hash)
  ├──< mcp_servers          (id PK, key, opencode_json, github_json, content_hash)
  ├──< binary_files         (id PK, filename, mime_type, size_bytes, content bytea)
  ├──< workflows            (id PK, slug, target_harness, stations jsonb, edges jsonb, content_hash)
  ├──< workflow_collections (id PK, slug, workflow_ids, extra_mcp/skill/agent_ids, file_ids, content_hash)
  ├──< skill_catalogs       (id PK, url)
  └──< api_keys             (id PK, key_prefix, key_hash unique, scopes jsonb, expires_at, revoked_at)

sync_events (revision serial PK — monotonic change log across all shared resource types)
```

### Table Reference

#### 1. `users`
Contains the sole local `admin` account, provisioned by `npm run db:migrate-admin`. A check constraint rejects other UIDs; registration is unavailable.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `serial` | `PRIMARY KEY` | Internal surrogate key |
| `uid` | `text` | `NOT NULL UNIQUE`, admin-only check | Fixed `admin` UID (foreign-key target for all owned tables) |
| `email` | `text` | `NOT NULL` | Empty for the local admin; never returned in public catalog responses |
| `password_hash` | `text` | Nullable until provisioning | Salted scrypt hash; login is unavailable until configured |
| `created_at` | `timestamp` | `DEFAULT now() NOT NULL` | First-seen timestamp |

#### 2. `auth_sessions`
Stores `token_hash` (SHA-256 primary key), `owner_id` (foreign key to `users.uid`, cascading delete), and `expires_at` (required timestamp). Raw session tokens and passwords are never stored. Sessions expire after 12 hours; expired rows are cleaned up on login.

#### 3. `definitions`
Stores Stations, AI Agents, Skills, and Workflow Policies.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Sanitized ID |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Contributor UID |
| `kind` | `text` | `NOT NULL` | `'station' \| 'agent' \| 'skill' \| 'workflow'` |
| `name` | `text` | `NOT NULL` | Display name |
| `filename` | `text` | `NOT NULL` | Target Markdown filename |
| `description` | `text` | `DEFAULT '' NOT NULL` | Short summary |
| `content` | `text` | `DEFAULT '' NOT NULL` | Full Markdown document |
| `tags` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `inputs` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` (station inputs) |
| `outputs` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` (station outputs) |
| `mandatory` | `boolean` | `DEFAULT false NOT NULL` | Auto-attached when `kind = 'workflow'` |
| `attached_files` | `jsonb` | `DEFAULT '[]' NOT NULL` | `SkillAttachedFile[]` (dynamically linked binary assets when `kind = 'skill'`) |
| `content_hash` | `text` | `NOT NULL` | SHA-256 canonical digest |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` | Audit timestamps |

#### 4. `mcp_servers`
Stores dual-format MCP server configurations.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Sanitized ID |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Contributor UID |
| `key` | `text` | `NOT NULL` | JSON config key |
| `name` | `text` | `NOT NULL` | Display name |
| `description` | `text` | `DEFAULT '' NOT NULL` | Summary |
| `opencode_json` | `text` | `DEFAULT '' NOT NULL` | OpenCode MCP JSON snippet |
| `github_json` | `text` | `DEFAULT '' NOT NULL` | GitHub/VS Code/Claude MCP JSON snippet |
| `tags` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `content_hash` | `text` | `NOT NULL` | SHA-256 canonical digest |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` | Audit timestamps |

#### 5. `binary_files`
Stores uploaded binary/reference files directly in PostgreSQL (`bytea`).

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Generated ID |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Uploader UID |
| `name` | `text` | `NOT NULL` | Display name |
| `filename` | `text` | `NOT NULL` | Sanitized filename |
| `description` | `text` | `DEFAULT '' NOT NULL` | Summary |
| `mime_type` | `text` | `DEFAULT 'application/octet-stream' NOT NULL` | MIME type |
| `size_bytes` | `integer` | `NOT NULL` | Payload size in bytes (max 10 MB) |
| `tags` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `content` | `bytea` | `NOT NULL` | Raw file bytes |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` | Audit timestamps |

#### 6. `workflows`
Stores published visual pipelines.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Workflow record ID |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Contributor UID |
| `title` / `slug` | `text` | `NOT NULL` | Display title and URL/export slug |
| `description` / `execution_notes` | `text` | `DEFAULT '' NOT NULL` | Narrative metadata |
| `target_harness` | `text` | `DEFAULT 'opencode' NOT NULL` | `'opencode' \| 'github-claude'` |
| `global_agent_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `global_skill_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `global_binary_file_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `mcp_server_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | `string[]` |
| `workflow_template_id` | `text` | `DEFAULT '' NOT NULL` | Legacy single policy ID |
| `workflow_policy_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Multi-policy IDs |
| `inline_definitions` | `boolean` | `DEFAULT false NOT NULL` | Inline flag |
| `variables` | `jsonb` | `DEFAULT '[]' NOT NULL` | `WorkflowVariable[]` |
| `network_policy_json` | `text` | nullable | Optional serialized `WorkflowNetworkPolicy` |
| `stations` | `jsonb` | `DEFAULT '[]' NOT NULL` | `CanvasStation[]` |
| `edges` | `jsonb` | `DEFAULT '[]' NOT NULL` | `PipelineEdge[]` |
| `canvas_annotations` | `jsonb` | `DEFAULT '{"phaseFrames":[],"stickyNotes":[]}' NOT NULL` | Visual-only `CanvasAnnotations` |
| `client_updated_at` | `text` | `NOT NULL` | Client-supplied ISO timestamp |
| `content_hash` | `text` | `NOT NULL` | SHA-256 canonical digest |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` | Server audit timestamps |

#### 7. `workflow_collections` (Workspaces)
Stores Workspaces (retained under the SQL table name `workflow_collections` for compatibility).

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Workspace ID |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Creator UID |
| `name` / `slug` | `text` | `NOT NULL` | Workspace name and shareable slug (`?collection=<slug>`) |
| `description` | `text` | `DEFAULT '' NOT NULL` | Summary |
| `workflow_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Member workflow IDs |
| `extra_mcp_server_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Global workspace MCP server IDs |
| `extra_skill_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Global workspace skill IDs |
| `extra_agent_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Global workspace AI agent IDs |
| `file_ids` | `jsonb` | `DEFAULT '[]' NOT NULL` | Global workspace binary file IDs |
| `preferred_harness` | `text` | `DEFAULT 'auto' NOT NULL` | `'auto'` or `ExportHarnessPreset` |
| `client_updated_at` | `text` | `NOT NULL` | Client ISO timestamp |
| `content_hash` | `text` | `NOT NULL` | SHA-256 canonical digest |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` | Server audit timestamps |

#### 8. `skill_catalogs`
Stores registered external HTTP skill catalog URLs (`https://` or local dev `http://localhost`).

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` |
| `url` | `text` | `NOT NULL` |
| `created_at` / `updated_at` | `timestamp` | `DEFAULT now() NOT NULL` |

#### 9. `api_keys`
Stores personal scoped API keys for external synchronizers and automation. Plaintext secrets are **never** stored.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | Key identifier |
| `owner_id` | `text` | `NOT NULL FK -> users.uid` | Issuing user UID |
| `name` | `text` | `NOT NULL` | Friendly label |
| `key_prefix` | `text` | `NOT NULL` | Display prefix (e.g. `ps_live_ab12cd34`) |
| `key_hash` | `text` | `NOT NULL UNIQUE` | SHA-256 hex digest of raw secret |
| `scopes` | `jsonb` | `DEFAULT '["read:catalog"]' NOT NULL` | Array of `'read:catalog'`, `'write:catalog'` |
| `expires_at` | `timestamp` | nullable | Optional expiration timestamp |
| `last_used_at` | `timestamp` | nullable | Updated asynchronously on authenticated requests |
| `revoked_at` | `timestamp` | nullable | Soft-revocation timestamp |
| `created_at` | `timestamp` | `DEFAULT now() NOT NULL` | Creation timestamp |

#### 10. `sync_events`
Append-only monotonic revision ledger enabling efficient incremental polling by external synchronizers.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `revision` | `serial` | `PRIMARY KEY` | Monotonically increasing integer cursor |
| `resource_type` | `text` | `NOT NULL` | `'definition' \| 'mcp_server' \| 'workflow' \| 'collection' \| 'binary_file' \| 'skill_catalog'` |
| `resource_id` | `text` | `NOT NULL` | Affected resource ID |
| `action` | `text` | `NOT NULL` | `'upsert' \| 'delete'` |
| `content_hash` | `text` | nullable | New hash on `upsert`, `null` on `delete` |
| `actor_id` | `text` | `NOT NULL` | UID of user or API key owner |
| `occurred_at` | `timestamp` | `DEFAULT now() NOT NULL` | Event timestamp |

---

## SQL Migration History

Schema changes are additive and tracked via Drizzle migrations:

| File | Description |
| --- | --- |
| `drizzle/0000_workspace_schema.sql` | Initial baseline creating all 9 tables and foreign keys to `users(uid)`. |
| `drizzle/0001_workspace_agents.sql` | Adds `extra_agent_ids jsonb NOT NULL DEFAULT '[]'` to `workflow_collections`. |
| `drizzle/0002_admin_account.sql` | Adds password hashes and admin sessions. Apply through `npm run db:migrate-admin` to transfer ownership and provision the sole admin account safely. |
| `drizzle/0003_skill_attached_files.sql` | Adds `definitions.attached_files jsonb NOT NULL DEFAULT '[]'` for supporting-file associations, including catalog imports. |
| `drizzle/0004_canvas_annotations.sql` | Adds `workflows.canvas_annotations jsonb NOT NULL DEFAULT '{"phaseFrames":[],"stickyNotes":[]}'` for visual-only phase frames and sticky notes. |
| `src/db/migrations/workspace-files.sql` | Idempotent additive migration ensuring `file_ids jsonb NOT NULL DEFAULT '[]'` exists on `workflow_collections`. |

---

## Browser-Local Persistence (`localStorage`)

Browser storage intentionally holds **only** the user's active unsaved working draft and local UI preferences—never the shared multi-user catalog.

| `localStorage` Key | Managed By | Contents |
| --- | --- | --- |
| `pipespec_current_workflow_v3` | `useWorkspacePersistence.ts` | Active local draft (`{ id, updatedAt, workflow, stations, edges, canvasAnnotations? }`), saved with a 250 ms debounce and flushed on `beforeunload`. |
| `pipespec_user_preferences_v1` | `userPreferences.ts` | Local UI preferences: `themeMode` (`'system' \| 'light' \| 'dark'`), `defaultTargetHarness` (`'opencode' \| 'github-claude'`), and `canvasDefaults` (`snapToGrid`, `showMinimap`, `showArtifactLinks`, `expandStationIo`). Automatically migrates legacy `pipespec_theme` on first load. |
| `pipespec_theme` | `userPreferences.ts` | Legacy compatibility mirror (`'light'` or `'dark'`; removed when `themeMode === 'system'`). |
| `pipespec_export_harness` | `useWorkspacePersistence.ts` | Last selected `ExportHarnessPreset` (defaults to `'opencode'`). |
| `pipespec_panel_layout_v1` | `useWorkspacePersistence.ts` | `{ left: boolean, right: boolean }` sidebar visibility flags. |
| `pipespec_library_width_v1` / `pipespec_inspector_width_v1` | `EditorWorkspace.tsx` | Custom `{ desktop: number, drawer: number }` pixel widths for resizable editor sidebars. |
| `pipespec_sidebar_groups_v2` | `LibrarySidebar.tsx` | Expanded/collapsed flags for collapsible Library sidebar sections (defaults to Stations expanded). |
| `pipespec_shared_network_policy_v1` | `networkPolicy.ts` | Browser-local advisory air-gapped `WorkflowNetworkPolicy` (defaults to `{ enabled: true, destinations: [] }`). Synchronized across tabs via `window` `storage` events. |
| `pipespec_editor_tour_v1` | `tourStorage.ts` | Completion/dismissal marker for the 10-step Interactive Editor Tour (cleared via **Reset local preferences & tour**). |
| `pipespec_workspace_v2` / `pipespec_pipeline_state_v1` | `workspaceMigrations.ts` | Legacy keys automatically migrated on startup into `pipespec_current_workflow_v3` and removed after save. |

---

## Navigation

- Previous: [Project Structure & Architecture](./project-structure.md)
- Next: [REST API, Authentication & Synchronizer Protocol](./api-reference.md)
- [Documentation Plan](./PLAN.md)
