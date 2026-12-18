# Security Model, Operations & Development Guide

This guide documents PipeSpec's security boundaries, local development workflow, test suite, database migrations, Cloud Run deployment requirements, and on-premise self-hosting considerations.

---

## 1. Security Model

The authoritative security invariants live in `/security_spec.md`. Key boundaries enforced by the runtime:

### Public Catalog & Zero-PII Exposure
- All shared definitions, MCP servers, binary file metadata, workflows, Workspaces, and skill catalogs are **publicly readable** so teams and anonymous explorers can inspect and export pipelines.
- User PII (`users.email`, display names, avatar URLs) is **never** returned in public catalog, manifest, or bundle responses—only opaque contributor UIDs (`ownerId`) are exposed for UI edit/delete permission checks.

### Identity & Access Control
- **Admin-Only Login**: A single local `admin` account uses a salted scrypt password hash. No Google login, auto-provisioning, or registration is available.
- **Expiring Sessions**: Random Bearer sessions expire after 12 hours and are stored as SHA-256 hashes. An HttpOnly, SameSite=Strict cookie (Secure in production) restores the browser session; logout revokes it server-side. Five failed login attempts block further attempts for one minute per server process. Use perimeter rate limiting for multiple instances.
- **Owner-Only Mutations**: Updates (`PUT` / `PATCH`) and deletes (`DELETE`) on `definitions`, `mcp_servers`, `workflows`, `workflow_collections`, and `binary_files` verify `existing.ownerId === req.authPrincipal.uid` server-side.
- **Scoped Personal API Keys**:
  - Minted exclusively via admin sessions (`sessionOnly: true` on `/api/v1/api-keys`).
  - Raw secrets (`ps_live_*`) are returned once on creation and stored only as **SHA-256 hashes** verified via `crypto.timingSafeEqual`.
  - Maximum **25 active keys per user**, with optional expiration (`expiresInDays`) and instant soft-revocation (`revoked_at`).
  - `read:catalog` keys cannot call any write route (`403 Forbidden`).

### Binary File Sandboxing & Packaged Skill Safeguards
- Uploads are bounded to **10 MB** per file in `multer.memoryStorage()` and stored in PostgreSQL `bytea`.
- Packaged Skill `.zip` uploads additionally enforce a **50-file** limit and **50 MB uncompressed total** byte budget (`MAX_SKILL_PACKAGE_TOTAL_BYTES`), rejecting ZIP bombs, path traversal (`..`), absolute paths, drive letters, hidden dotfile segments, and collisions with `SKILL.md` (`sanitizeSkillRelativePath`).
- Filenames are sanitized against path traversal and unsafe characters before storage and export.
- Downloads (`GET /api/v1/binary-files/:id/content` and `/api/binary-files/:id/content`) always send:
  - `Content-Disposition: attachment; filename="..."`
  - `X-Content-Type-Options: nosniff`
  - `Content-Security-Policy: sandbox`
  so uploaded HTML, SVG, or script files can never execute in the application origin.

### Advisory vs. Enforced Policies
- **Air-Gapped Network Policy** (`Settings → Security`) is stored browser-locally (`pipespec_shared_network_policy_v1`) and compiled into `WORKFLOW.md` and `opencode.json` as an **advisory** posture. True egress blocking must be enforced by the host, container, or harness runtime.
- **Run Checkpoints** (`.pipespec/runs/<workflow-id>.json`) are declarative execution instructions emitted into `WORKFLOW.md`; PipeSpec itself does not execute pipelines or access external runtime filesystems.

### Retired Cloud Firestore Notice
Cloud Firestore and Firebase Storage are **retired** for application data and their legacy rule/blueprint files have been removed from the repository. All shared catalog records and binary blobs live in PostgreSQL.

---

## 2. Environment Variables

Defined in `.env.example` (do not commit secrets):

| Variable | Required In | Purpose |
| --- | --- | --- |
| `SQL_HOST` | Dev & Prod | PostgreSQL / Cloud SQL host or Unix socket path |
| `SQL_DB_NAME` | Dev & Prod | PostgreSQL database name |
| `SQL_USER` | Dev & Prod | Runtime application database user |
| `SQL_PASSWORD` | Dev & Prod | Runtime application database password |
| `SQL_ADMIN_USER` | Migrations (`drizzle-kit`) | Elevated schema-migration user |
| `SQL_ADMIN_PASSWORD` | Migrations (`drizzle-kit`) | Elevated schema-migration password |
| `PORT` / `DEFAULT_APP_PORT` | Prod / Dev | HTTP listen port (defaults to `3000`) |
| `NODE_ENV` | Prod | Set to `'production'` to serve static `dist/` and disable `/api/demo-skill-catalog` |
| `APP_URL` | Optional | Public URL of the deployed service |
| `ADMIN_PASSWORD` | Admin migration only | Sets the sole admin account's password; not needed by the running server after provisioning |
| `DISABLE_HMR` | AI Studio Dev | When `'true'`, disables Vite HMR and file watching |

---

## 3. Local Development & npm Scripts

From `package.json`:

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite middleware on port `3000` via `tsx server.ts`. Also mounts the dev-only mock catalog at `http://localhost:3000/api/demo-skill-catalog/`. |
| `npm run build` | Builds the production React SPA into `dist/` via `vite build` (also copies `src/assets` if present). |
| `npm start` | Starts the production server directly with native Node.js (`node server.ts`), serving APIs and static `dist/`. |
| `npm run lint` | Runs strict TypeScript type-checking across the entire repo (`tsc --noEmit`). |
| `npm run db:migrate-admin` | Transactionally transfers existing data to admin and provisions its password from `ADMIN_PASSWORD`. |
| `npm run clean` | Removes `dist/` and `server.js`. |

---

## 4. Testing Strategy

PipeSpec has extensive co-located unit and component tests (`*.test.ts` and `*.test.tsx`) powered by Node.js's built-in `node:test` runner via `tsx`:

```bash
# Run pure utility, server helper, and DB unit tests
npx --yes tsx --test src/utils/*.test.ts src/server/*.test.ts src/db/*.test.ts

# Run specific feature tests
npx --yes tsx --test src/features/canvas/*.test.ts \
                     src/features/skillCatalog/skillCatalog.test.ts \
                     src/state/uiReducer.test.ts
```

Key covered areas:
- **Canvas & Editor Logic**: `canvasGeometry.test.ts`, `alignmentGuides.test.ts`, `canvasClipboard.test.ts`, `canvasAnnotations.test.ts`, `bulkStations.test.ts`, `editorTabs.test.ts`, `workflowDirtyState.test.ts`, `uiReducer.test.ts`
- **Compilers & Exporters**: `workflowGenerator.test.ts`, `harnessPresets.test.ts`, `harnessRegistry.test.ts`, `multiWorkflowExporter.test.ts`, `skillAttachmentsExport.test.ts`, `workspaceScriptGenerator.test.ts`
- **Validators & Linters**: `pipelineLinter.test.ts`, `frontmatterValidator.test.ts`, `stationFrontmatter.test.ts`, `artifactContracts.test.ts`, `mcpConfig.test.ts`, `networkPolicy.test.ts`, `workflowVariables.test.ts`, `binaryFiles.test.ts`
- **Importers & Serialization**: `bundleImporter.test.ts`, `skillPackageUpload.test.ts`, `markdownParser.test.ts`, `catalogSerializer.test.ts`, `workspaceMigrations.test.ts`, `workspaceStore.test.ts`
- **Backend & Sync**: `catalogApiHelpers.test.ts`, `apiKeysHelpers.test.ts`, `binaryFileApiHelpers.test.ts`, `demoSkillCatalog.test.ts`, `catalog.test.ts`, `catalogSkillImport.test.ts`
- **UI & Components**: `EditorTour.test.tsx`, `WorkspaceEditor.test.tsx`, `WorkflowsView.test.tsx`, `LibraryManagerView.test.tsx`, `DefinitionModal.test.tsx`, `DefinitionEditors.test.tsx`, `McpServerModal.test.tsx`, `BinaryFileModal.test.tsx`, `ExportModal.test.tsx`, `InspectorAssignments.test.tsx`, `NetworkPolicySettings.test.tsx`, `MarkdownPreview.test.tsx`, `ResizableLibraryPanel.test.tsx`, `useLibraryHandlers.test.tsx`

---

## 5. Database Migrations & Cloud Run Deployment

### Schema Migrations (Drizzle + PostgreSQL)

Schema definitions live in `src/db/schema.ts` and Drizzle Kit is configured in `src/db/drizzle.config.ts`:

```bash
# Generate a new SQL migration after editing src/db/schema.ts
npx drizzle-kit generate --config=src/db/drizzle.config.ts

# Apply schema changes to PostgreSQL (requires SQL_ADMIN_USER / SQL_ADMIN_PASSWORD)
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

Always prefer **additive** migrations (`ADD COLUMN ... DEFAULT ... NOT NULL`) so zero-downtime Cloud Run rollouts remain compatible with running revisions.

### Admin-Only Data Migration

Before deploying this authentication change, stop older application revisions and back up PostgreSQL. Configure the SQL variables above and supply `ADMIN_PASSWORD` through your local environment or secret manager, then run:

```bash
npm run db:migrate-admin
```

The command applies `drizzle/0002_admin_account.sql` once, transfers all catalog resources and API keys to `admin`, rewrites sync actors, emits ownership-change sync events, and deletes other user accounts only after transferring their data. It compares row counts and fingerprints of every resource's non-ownership fields before committing; verification failures roll back the transaction. Only `uid = 'admin'` is permitted afterward. It also grants the configured runtime database role access to the new session table.

Use this command rather than `drizzle-kit push` for this change: schema push alone does not migrate ownership or provision the account. Rerunning the command resets the password and invalidates all interactive sessions without changing catalog data. Existing API keys remain valid with their previous scope/expiry/revocation state, so revoke them explicitly if their former holders must lose access. Never expose a temporary weak password publicly; use HTTPS in production.

The migration integration test uses a separate temporary schema in the configured PostgreSQL database and removes it afterward:

```powershell
$env:PIPESPEC_TEST_DATABASE='1'
npx tsx --test src\db\migrateAdmin.test.ts src\server\authRoutes.test.ts
```

### Skill Attachment Migration

Before running the updated server, apply `drizzle/0003_skill_attached_files.sql` using the SQL administrator connection if `definitions.attached_files` does not already exist. This additive migration initializes existing definitions with empty attachment lists and preserves all content. Do not rerun admin provisioning just to add this column.

The opt-in PostgreSQL test `src/server/catalogSkillImport.test.ts` uses an isolated temporary schema to verify catalog imports, byte-preserving ZIP exports, reimports, and transactional rollback. Run it with `PIPESPEC_TEST_DATABASE=1` alongside the admin tests above.

### Canvas Annotations Migration

Before running a server build that persists Phase Frames and Sticky Notes, apply `drizzle/0004_canvas_annotations.sql` using the SQL administrator connection if `workflows.canvas_annotations` does not already exist. This additive migration adds `canvas_annotations JSONB NOT NULL DEFAULT '{"phaseFrames":[],"stickyNotes":[]}'::jsonb` to `workflows` without modifying existing workflow graphs.

### Cloud Run Production Startup Requirements

Cloud Run builds with `npm run build` and starts containers with `npm start` (`node server.ts`), expecting the process to bind `0.0.0.0:$PORT` (default `3000`).

**Critical Startup Checklist:**
1. **Explicit `.ts` extensions on server-reachable imports**: Node.js v22 native TypeScript execution requires explicit `.ts` extensions on every relative `import` reachable from `server.ts` (`src/server/*`, `src/middleware/*`, `src/db/*`, `src/lib/*`, and shared modules in `src/utils/*` and `src/features/mcp/*`). Missing `.ts` extensions cause `ERR_MODULE_NOT_FOUND` and fail Cloud Run health checks.
2. **Non-blocking startup**: Database pools (`pg.Pool`) connect lazily on first query so Express binds port `3000` immediately.
3. **Production guard**: `NODE_ENV=production` disables `vite` middleware and `/api/demo-skill-catalog` and serves pre-built files from `dist/`.

---

## 6. On-Premise / Self-Hosted Deployment Notes

Because all application data now lives in a single **PostgreSQL** database behind `/api/v1/*`:

- **Database**: Point `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, and `SQL_PASSWORD` at any standard self-hosted PostgreSQL 15+ instance and run the SQL migrations in `drizzle/`.
- **Automation / Synchronizers**: Work out-of-the-box on-premise using `ps_live_*` API keys (verified purely against PostgreSQL `api_keys` with zero external cloud calls).
- **Interactive Login**: Uses the local admin account and PostgreSQL sessions; no Google Identity or Firebase connection is needed.

---

## Navigation

- Previous: [PipeSpec Feature Handbook (User Guide)](./handbook.md)
- Next: [Documentation Index](./README.md)
- [Documentation Plan](./PLAN.md)
