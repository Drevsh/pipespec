# PipeSpec Shared Catalog Security Specification

## Authentication and storage

Interactive authentication uses a single local `admin` account. Google/Firebase sign-in and registration are not available. Passwords are stored as salted scrypt hashes; random, 12-hour session tokens are stored only as SHA-256 hashes in PostgreSQL. The browser restores its session using an HttpOnly, SameSite=Strict cookie (Secure in production) and holds its Bearer token in memory. Logout revokes the server-side session. All shared catalog data, workspaces, skill catalogs, workflows, MCP configurations, and file contents are stored in PostgreSQL through the REST API. There is no Firestore storage fallback.

Run `npm run db:migrate-admin` with `ADMIN_PASSWORD` and the SQL migration credentials configured before deploying this version. The transactional migration transfers all resource and API-key ownership and sync actors to `admin`, removes other accounts, and enforces an admin-only database constraint. It verifies resource counts and non-ownership content before committing. Existing API keys retain their scopes, expiration and revocation state; revoke them explicitly if prior holders must lose access. A temporary weak password must not be used on a publicly exposed service.

The `catalogSerializer` module is a pure shared wire-format serializer used by the PostgreSQL API; it does not connect to Firestore.

## Workflow execution and recovery

Stations can be marked optional in the editor. The flag is saved in workflow snapshots and published workflows; older stations remain required. Optional stations may be skipped only when not applicable, with a recorded reason and downstream-input validation. Failure is not a skip.

Generated workflow Markdown directs the harness to execute stations, respect transition conditions and approval gates, and request human approval when authorized recovery is unavailable or remediation requires authorization. It instructs the harness to create a workspace-root `.pipespec/runs/<workflow-id>.json` checkpoint before execution and update it before each station begins and after status or approval changes. The checkpoint records active station IDs, attempts, outputs, errors, skip reasons, and approvals, with serialized atomic writes and reconciliation before resuming interrupted work. PipeSpec does not execute stations or maintain run files itself.

## Workspaces

The UI calls workflow collections **workspaces**. Workflows and Workspaces have separate navigation tabs: the former browses individual workflows, while the latter lists workspace cards and opens full-page details. All workflows and Unassigned are workflow filters, not workspace navigation. Existing document IDs, the `workflowCollections` storage path, `/collections` API routes, and `?collection=` share links remain compatible. Workflow membership badges open the corresponding workspace.

Workspaces reference reusable workflows, agents, MCP configurations, skills, and Library files rather than copying them. They may be empty or contain only resources. Creation uses a full-page Details / Resources / Review wizard; resource selection may be skipped, and Back retains selections. After saving, the new workspace opens directly. Existing workspaces are edited on their detail page using Workflows, Agents, MCP servers, Files, Skills, and Settings tabs, with explicit Save Changes. Unsaved workspace changes prompt before leaving the page or navigating away.

Workspace resources are global configuration, independent of workflow assignments. Editable resource lists show all available Library agents, skills, MCP configurations, and files; only direct workspace assignments are checked and counted. Workflow assignments never automatically select resources here. No separate Add mode is required. Read-only details show only direct workspace assignments. Agents, skills, and MCP lists are always searchable, including small lists and read-only details; filtering preserves selections. Lists grow with their contents and use page scrolling rather than small, fixed-height nested scroll areas.

Direct workspace resources are included in single-, multi-, and resource-only bundles without rewriting workflow or station assignments. Workflow-specific resources remain available to their workflows but are not listed as workspace global resources. Workspace snapshots separately record global agent, skill, MCP, and file membership, and unavailable references must be restored or removed before exporting. Creating a workflow from an existing workspace publishes it and adds its membership; creating an MCP configuration or uploading a file adds it to the Library, where it can then be selected for the workspace.

Legacy workspace records without `fileIds` load with an empty direct file list. Workspace resources remain public; do not store credentials in shared configurations.

The PostgreSQL API stores workspace file membership in `workflow_collections.file_ids` and agent membership in `extra_agent_ids`; both participate in catalog change hashes and sync responses. Existing SQL databases need the additive [workspace file migration](src/db/migrations/workspace-files.sql) and [workspace agent migration](drizzle/0001_workspace_agents.sql) before restarting the server. The migrations preserve existing rows and initialize their direct lists to empty. No SQL table or API route rename is required.

The generated [initial PostgreSQL schema](drizzle/0000_workspace_schema.sql) describes all application tables for a fresh database. Do not apply its table-creation statements wholesale to an existing database; add only missing tables or columns, preserving existing data.

## Workflow policies

Workflow policy definitions in the shared Library can be assigned together. Marking a policy mandatory automatically assigns it to workflows on creation, import and export; it cannot be removed while mandatory. Existing workflows also pick up mandatory policies when displayed or exported. Unmarking a policy leaves existing assignments in place until removed. Policies are advisory instructions, not enforcement. Mandatory status is shared publicly with the policy, so any contributor who can edit their own policy can make it mandatory for users of the shared catalog.

Single-workflow bundles preserve policy assignments and mandatory status in `pipeline.json` and policy Markdown. Older workflows with a single policy are migrated on load. Multi-workflow bundle import remains unsupported.

## Workflow network policies

The Security tab configures one browser-local advisory network policy for every workflow export. The Air-gapped network policy checkbox controls whether it is included: enabled adds the policy and OpenCode network restrictions; disabled omits both, including older per-workflow restrictions, for normal-network execution. Saved destinations are retained when disabled. It starts enabled with an empty allowlist (deny all network calls). It is not network enforcement. Air-gapped execution requires independent controls covering the harness, tools, MCP servers, and subprocesses. IP/port filtering alone does not enforce HTTP paths or methods. PipeSpec itself may use cloud services; this policy does not make the editor offline.

Destination ports are optional. An omitted port permits any port on the specified host and protocol; specify a port to restrict it.

When an enabled network policy is exported with OpenCode configuration, the generated OpenCode V2 configuration denies web fetch by default and allows exact URLs for HTTP or HTTPS destinations permitting GET. For destinations with no specified port, OpenCode permits only URLs that omit the port; explicitly ported URLs remain allowed by the advisory policy but require another tool. Web search, browser and Code Mode remain denied. OpenCode URL rules do not enforce HTTP methods, redirects, shell commands, MCP servers or other processes; an independently enforced execution boundary is still required. A merged export with differing workflow policies denies all web fetches if any policy is enabled.

When enabled, exports, including workspace backups, contain the shared policy and its destinations; when disabled, they omit the policy. Do not put credentials in the policy or share sensitive hostnames unintentionally. The browser-local policy is not synchronized to the public catalog, and importing a backup does not replace the browser-local policy. Previously saved per-workflow policies remain part of those workflows, and published workflows are publicly readable. Multi-workflow bundle import is not supported.

## HTTP skill catalogs

Settings lists public catalog URLs stored in PostgreSQL. The admin can add and remove URLs and import skills. Import is manual and uses direct browser requests without credentials, so catalogs must allow CORS and redirects are not supported. URLs must not contain credentials, query parameters, or fragments; never publish secrets in a URL. An import downloads the entry Markdown and every listed supporting file, storing the bytes and skill attachments in one transaction. Supporting files are not executed by PipeSpec; review instructions, scripts, and references before using them. Portable relative paths are required; traversal, hidden segments, duplicate paths, and collisions with `SKILL.md` are rejected. Limits are 200 skills, 50 supporting files per skill, 200 supporting files overall, 10 MB per supporting file, and 20 MB total. Missing files abort the import. Reimports update stable file IDs; removed attachments do not delete Library files. Security network policy is advisory for workflow execution and does not govern the editor's catalog requests.

Catalog URLs and imported skills are saved through authenticated PostgreSQL API routes.

For local testing, `npm run dev` serves a public, CORS-enabled demo catalog at `http://localhost:3000/api/demo-skill-catalog/` (or the configured development port). It is not served in production.

## PostgreSQL API access model

Catalog reads are public. Interactive writes require an active admin session; API-key writes require an active admin-owned key with `write:catalog` scope. The server derives ownership from the authenticated principal, checks ownership for updates and deletes, validates input, and assigns database timestamps. API keys cannot manage other API keys: key management requires an authenticated admin session. File contents are served through the PostgreSQL-backed file API, with the existing size and metadata validation.

## Historical Firestore specification

The following rules specification and associated Firestore fixtures describe the retired storage backend, not the current PostgreSQL API. They must not be used as deployment instructions or as evidence of current API enforcement.

### Data Invariants & Access Model

1. **Public Read Catalog (Zero PII)**: `/definitions/{definitionId}`, `/mcpServers/{serverId}`, `/workflows/{workflowId}`, `/binaryFiles/{fileId}`, and `/workflowCollections/{collectionId}` store publicly usable stations, AI agents, skills, workflow policies, MCP server configs, workflows, binary/reference file metadata, and curated workflow collections. Zero PII (no email, phone, or address) is stored in any document.
2. **Explicit Visibility Gate**: Every catalog document must have `visibility == 'public'`. Both `allow get` and `allow list` explicitly evaluate `existing().visibility == 'public'` (no blanket `allow read: if true;`), requiring client queries to filter with `where('visibility', '==', 'public')`.
3. **Verified Authenticated Writes Only**: Unauthenticated visitors cannot create, update, or delete any document. Creating a new definition, MCP server, workflow, binary file record, or workflow collection requires `request.auth != null && request.auth.token.email_verified == true` and `incoming().ownerId == request.auth.uid`.
4. **Contributor Ownership on Update & Delete**: Only the original verified contributor (`existing().ownerId == request.auth.uid`) can update or delete an existing catalog entry. `ownerId`, `id`, `visibility`, `storagePath`, `sizeBytes`, and `createdAt` are strictly immutable on binary file metadata.
5. **Strict Keys, Path Hardening, Volumetric Bounds, and Temporal Integrity**: Every collection enforces `isValidId()` on single-doc operations, exact `keys().hasAll(...) && keys().hasOnly(...)`, action-based `affectedKeys().hasOnly(...)` on update, bounded strings/arrays (including 10 MB `sizeBytes <= 10485760`, scoped `public_files/{uid}/{fileId}/` storagePath, HTTPS-only `downloadUrl`), and `request.time` server timestamps.

### Historical adversarial Firestore payloads

| # | Attack Vector | Target Path | Adversarial Payload / Action | Violated Pillar |
|---|---|---|---|---|
| 1 | **Unauthenticated Create** | `/definitions/def-1` | `CREATE` with `request.auth == null` | Auth Write Gate |
| 2 | **Unverified Email Create** | `/definitions/def-1` | `CREATE` as `alice` with `email_verified: false` | Verified Users Mandate |
| 3 | **Cross-User Update (Vandalism)** | `/definitions/def-1` | `UPDATE` on `alice`'s definition as verified `bob` | Contributor Ownership |
| 4 | **Cross-User Delete** | `/workflows/wf-1` | `DELETE` on `alice`'s workflow as verified `bob` | Contributor Ownership |
| 5 | **Identity Spoofing on Create** | `/workflows/wf-1` | `CREATE` as `alice` with `{ "ownerId": "bob", ... }` | Pillar 2 / Identity Integrity |
| 6 | **Shadow Field Injection** | `/definitions/def-1` | `CREATE` with all valid fields plus `"isAdmin": true` | Pillar 2 / Strict Keys |
| 7 | **Private/Invalid Visibility Leak** | `/definitions/def-1` | `GET` or `LIST` on doc with `visibility != "public"` | Pillar 8 / Visibility Gate |
| 8 | **Path Variable ID Poisoning** | `/workflows/bad$id!with*junk` | `CREATE` with non-alphanumeric or >128 char doc ID | Pillar 3 / Path Hardening |
| 9 | **Immutable Field Tampering** | `/definitions/def-1` | `UPDATE` attempting to change `ownerId`, `visibility`, or `createdAt` | Pillar 4 / Immortal Field |
| 10 | **Client Timestamp Spoofing** | `/mcpServers/mcp-1` | `CREATE` with client-forged `createdAt` instead of `request.time` | Temporal Integrity |
| 11 | **Value Poisoning on Allowed Key** | `/definitions/def-1` | `UPDATE` changing `kind` to `"invalid-kind"` or oversized `name` | Pillar 2 / Anti-Update-Gap |
| 12 | **Array Exhaustion / Type Poisoning** | `/definitions/def-1` | `CREATE` with `tags: [12345]` or `tags` length > 30 | Pillar 5 / Total Array Guarding |
| 13 | **Empty Collection Name or Workflows** | `/workflowCollections/col-1` | `CREATE` with `name: ""` or `workflowIds: []` or invalid `preferredHarness` | Pillar 2 & 5 / Collection Schema |
| 14 | **Cross-User Collection Hijack** | `/workflowCollections/col-1` | `UPDATE` or `DELETE` on `alice`'s collection as verified `bob` | Contributor Ownership |
| 15 | **Collection Extra Attachment Poisoning** | `/workflowCollections/col-1` | `CREATE`/`UPDATE` with invalid IDs or >100 items in `extraMcpServerIds` or `extraSkillIds` | Pillar 5 / Total Array Guarding |
| 16 | **Oversized Binary File (>10 MB)** | `/binaryFiles/file-1` | `CREATE` with `sizeBytes: 10485761` (>10 MB) or negative `sizeBytes` | Volumetric 10 MB Cap |
| 17 | **Malicious Binary URL or Storage Path Spoofing** | `/binaryFiles/file-1` | `CREATE` with `downloadUrl: "javascript:alert(1)"` or `storagePath` outside `public_files/{uid}/{fileId}/` | URL / Path Integrity |
| 18 | **Cross-User Binary File Tampering** | `/binaryFiles/file-1` | `UPDATE` or `DELETE` on `alice`'s binary file as verified `bob` | Contributor Ownership |
