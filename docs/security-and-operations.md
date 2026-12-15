# Security Model, Operations & Development Guide

This guide documents PipeSpec's security boundaries, local development workflow, test suite, database migrations, Cloud Run deployment requirements, and on-premise self-hosting considerations.

---

## 1. Security Model

The authoritative security invariants live in `/security_spec.md`. Key boundaries enforced by the runtime:

### Public Catalog & Zero-PII Exposure
- All shared definitions, MCP servers, binary file metadata, workflows, Workspaces, and skill catalogs are **publicly readable** so teams and anonymous explorers can inspect and export pipelines.
- User PII (`users.email`, display names, avatar URLs) is **never** returned in public catalog, manifest, or bundle responses—only opaque contributor UIDs (`ownerId`) are exposed for UI edit/delete permission checks.

### Identity & Access Control
- **Firebase Authentication Only**: Firebase is used strictly for Google OAuth sign-in on the client (`src/firebase.ts`) and server-side ID token verification (`firebase-admin` `adminAuth.verifyIdToken()` in `src/middleware/auth.ts`).
- **Verified Email Requirement**: Writes via Firebase ID tokens require `decodedToken.email_verified === true`.
- **Owner-Only Mutations**: Updates (`PUT` / `PATCH`) and deletes (`DELETE`) on `definitions`, `mcp_servers`, `workflows`, `workflow_collections`, and `binary_files` verify `existing.ownerId === req.authPrincipal.uid` server-side.
- **Scoped Personal API Keys**:
  - Minted exclusively via verified Firebase sessions (`firebaseOnly: true` on `/api/v1/api-keys`).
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
| `FIREBASE_PROJECT_ID` | Optional | Override Firebase project ID for `firebase-admin` (falls back to `firebase-applet-config.json`) |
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
| `npm run clean` | Removes `dist/`. |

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
- **Canvas & Editor Logic**: `canvasGeometry.test.ts`, `alignmentGuides.test.ts`, `canvasClipboard.test.ts`, `workflowDirtyState.test.ts`, `uiReducer.test.ts`
- **Compilers & Exporters**: `workflowGenerator.test.ts`, `harnessPresets.test.ts`, `harnessRegistry.test.ts`, `multiWorkflowExporter.test.ts`, `skillAttachmentsExport.test.ts`
- **Validators & Linters**: `pipelineLinter.test.ts`, `frontmatterValidator.test.ts`, `stationFrontmatter.test.ts`, `artifactContracts.test.ts`, `mcpConfig.test.ts`, `networkPolicy.test.ts`, `workflowVariables.test.ts`, `binaryFiles.test.ts`
- **Importers & Serialization**: `bundleImporter.test.ts`, `skillPackageUpload.test.ts`, `markdownParser.test.ts`, `catalogSerializer.test.ts`, `workspaceMigrations.test.ts`, `workspaceStore.test.ts`
- **Backend & Sync**: `catalogApiHelpers.test.ts`, `apiKeysHelpers.test.ts`, `binaryFileApiHelpers.test.ts`, `demoSkillCatalog.test.ts`, `catalog.test.ts`
- **UI & Components**: `EditorTour.test.tsx`, `WorkspaceEditor.test.tsx`, `WorkflowsView.test.tsx`, `LibraryManagerView.test.tsx`, `DefinitionModal.test.tsx`, `InspectorAssignments.test.tsx`, `NetworkPolicySettings.test.tsx`, `MarkdownPreview.test.tsx`, `ResizableLibraryPanel.test.tsx`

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
- **Interactive Login**: Currently uses Firebase Auth Google sign-in. For fully air-gapped on-premise environments without Google Identity, swap `src/middleware/auth.ts` (the Firebase `adminAuth.verifyIdToken` branch) and `src/state/AuthContext.tsx` to validate your internal OIDC / Keycloak / Authentik JWT provider while keeping all PostgreSQL repositories, API key auth, and `/api/v1/*` routes unchanged.

---

## Navigation

- Previous: [PipeSpec Feature Handbook (User Guide)](./handbook.md)
- Next: [Documentation Index](./README.md)
- [Documentation Plan](./PLAN.md)
