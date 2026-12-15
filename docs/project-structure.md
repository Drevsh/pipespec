# Project Structure & Architecture

PipeSpec is a full-stack TypeScript application composed of a **React + Vite Single-Page Application (SPA)** and an **Express REST API server** backed by **PostgreSQL (Cloud SQL)** via **Drizzle ORM**, with **Firebase Authentication** used exclusively for Google sign-in and server-side ID token verification.

PipeSpec authors, validates, and compiles declarative AI agentic pipeline specifications (`WORKFLOW.md`, agent/skill/station Markdown files, MCP JSON configs, and binary assets) into ready-to-run harness bundles. It does **not** execute AI pipelines itself.

---

## High-Level System Architecture

```text
+-------------------------------------------------------------------------+
|                           Browser SPA (React 19)                        |
|  TopBar | EditorWorkspace | LibraryManagerView | WorkflowsView          |
|  WorkspaceEditor | Settings (Security / Skills Catalog / API & Sync)    |
|                                                                         |
|  State Layer:                                                           |
|   - AuthContext (Firebase Auth popup sign-in, Bearer ID tokens)         |
|   - WorkspaceContext (undo/redo historyReducer, uiReducer, selectors)   |
|   - useWorkspacePersistence (localStorage draft, theme, layout, tour)   |
|   - useCloudWorkspaceSync (PostgreSQL catalog hydration & writes)       |
+-------------------+-----------------------------------+-----------------+
                    | HTTPS (Public GET / Bearer Auth)  |
                    v                                   |
+-------------------------------------------------------+-----------------+
|                     Express Server (server.ts :3000)                    |
|                                                                         |
|  Middleware:                                                            |
|   - verifyOptionalReadAuth  (public read + validates supplied keys)     |
|   - requirePrincipal / requireAuth  (Firebase ID token OR API key)      |
|                                                                         |
|  Routers:                                                               |
|   - /api/v1/*                (catalogV1Routes.ts — CRUD, sync, bundles) |
|   - /api/v1/api-keys         (apiKeyRoutes.ts — Firebase-only key mgmt) |
|   - /api/v1/binary-files     (binaryFileRoutes.ts — multipart + blob)   |
|   - /api/binary-files        (legacy alias to binaryFileRoutes.ts)      |
|   - /api/demo-skill-catalog  (dev-only mock HTTP skill catalog)         |
|   - Vite middleware (dev) / express.static('dist') (production)         |
+-------------------+-----------------------------------+-----------------+
                    |                                   |
        Drizzle ORM (pg Pool)                 Firebase Admin SDK
                    |                                   |
                    v                                   v
      +---------------------------+       +---------------------------+
      |   PostgreSQL / Cloud SQL  |       |  Firebase Authentication  |
      |   (9 relational tables +  |       |  (Google OAuth sign-in &  |
      |    sync_events audit log) |       |   verifyIdToken ONLY)     |
      +---------------------------+       +---------------------------+
                    ^
                    | Polling / ETag / Incremental Sync (Bearer ps_live_*)
      +---------------------------+
      |   External Synchronizer   |
      |   & CI/CD Automation      |
      +---------------------------+
```

> **Storage Note:** Cloud Firestore is retired for application storage. All shared definitions, MCP servers, binary files, workflows, workspaces, skill catalogs, API keys, and sync events live exclusively in PostgreSQL.

---

## Repository Directory Layout

```text
/
├── server.ts                        # Express HTTP server entry point (dev: tsx, prod: node)
├── index.html                       # SPA HTML entry point
├── package.json                     # Dependencies and npm scripts
├── tsconfig.json                    # TypeScript compiler configuration
├── vite.config.ts                   # Vite build & Tailwind v4 configuration
├── eslint.config.mjs                # ESLint flat config
├── metadata.json                    # Application identity and capabilities metadata
├── .env.example                     # Required runtime & database environment variables
├── security_spec.md                 # Authoritative security & functional invariants
├── firebase-applet-config.json      # Public Firebase Web SDK config (Auth)
├── drizzle/                         # Generated Drizzle SQL migrations & metadata journal
│   ├── 0000_workspace_schema.sql
│   ├── 0001_workspace_agents.sql
│   └── meta/
├── docs/                            # Project technical docs & user handbook (this folder)
└── src/
    ├── main.tsx                     # React DOM root mount (ErrorBoundary -> Auth -> Workspace -> App)
    ├── App.tsx                      # Top-level view switcher, URL ?collection= loader, EditorTour
    ├── index.css                    # Global Tailwind v4 stylesheet & theme tokens
    ├── firebase.ts                  # Client Firebase Auth initialization
    ├── types/                       # Shared domain TypeScript interfaces
    ├── data/                        # Built-in starter definitions, presets, and starter MCP servers
    ├── state/                       # React contexts & UI state reducer
    ├── hooks/                       # Side-effect hooks (persistence, cloud sync, shortcuts, touch drag)
    ├── components/                  # Top-level views, modals, popovers, and shared UI primitives
    ├── features/                    # Domain-grouped UI and feature modules
    ├── utils/                       # Pure compilers, linters, validators, importers, API clients
    ├── server/                      # Express route factories & server-side helpers
    ├── middleware/                  # Express authentication & scope-enforcement middleware
    ├── db/                          # Drizzle ORM schema, connection pool, query modules & SQL migrations
    └── lib/                         # Server-side Firebase Admin SDK initialization
```

---

## Layer-by-Layer Breakdown

### 1. Application Entry Points

| File | Responsibility |
| --- | --- |
| `server.ts` | Boots Express on port `3000` (or Cloud Run `PORT`), mounts all `/api/*` routers, returns JSON `404` for unknown `/api/*` paths, attaches Vite middleware in dev (`NODE_ENV !== 'production'`), and serves `dist/` with SPA fallback in production. |
| `src/main.tsx` | Mounts React into `#root` wrapped in `<ErrorBoundary>`, `<AuthProvider>`, and `<WorkspaceProvider>`. |
| `src/App.tsx` | Orchestrates top-level navigation (`editor`, `markdown`, `library`, `workflows`, `workspaces`, `security`) with `React.lazy` + `Suspense` code splitting for secondary views, deep-linking via `?collection=<slug>`, unsaved-changes guard on `WorkspaceEditor`, the 10-step `EditorTour`, and global `AppModals`. |

### 2. Frontend Components (`src/components/`)

Top-level views, drawers, modals, and reusable UI chrome:

- **Navigation & Shell**: `TopBar.tsx`, `EditorWorkspace.tsx`, `ResizablePanel.tsx`, `GlobalScopeBar.tsx`, `CloudAccountMenu.tsx`, `WorkspaceSwitcherPopover.tsx`, `ErrorBoundary.tsx`
- **Primary Views**:
  - `PipelineCanvas.tsx` — Interactive 2D node-and-edge graph editor
  - `LibrarySidebar.tsx` — Left editor drawer for drag-and-drop stations, agents, skills, policies, MCP servers, and files
  - `InspectorPanel.tsx` — Right editor drawer showing Station, Edge, or Workflow settings plus live `WORKFLOW.md` preview
  - `WorkflowMarkdownView.tsx` — Full-screen rendered / raw `WORKFLOW.md` view
  - `LibraryManagerView.tsx` — Full-page catalog browser, uploader, and editor for all library resource kinds
  - `WorkflowsView.tsx` — Gallery of saved workflows and Workspaces list/detail shell
  - `WorkspaceEditor.tsx` — 3-step Workspace creation wizard and 6-tab Workspace detail editor
- **Modals & Overlays**: `AppModals.tsx` (lazy-loads heavy modals on demand via `React.lazy` + `Suspense`), `DefinitionModal.tsx` (supports full edit mode and read-only preview mode), `McpServerModal.tsx`, `BinaryFileModal.tsx`, `NewWorkflowModal.tsx`, `StationUploadReviewModal.tsx`, `ExportModal.tsx`, `ImportModal.tsx`, `CommandPaletteModal.tsx`, `DiagnosticsPopover.tsx`, `ShortcutsPopover.tsx`, `AddToCollectionPopover.tsx`, `MarkdownPreview.tsx`, `EditorTour.tsx` — all modals support `Escape`-to-close.

### 3. Domain Feature Modules (`src/features/`)

Feature-sliced sub-modules that keep domain logic and focused sub-components cohesive:

| Directory | Contents & Responsibility |
| --- | --- |
| `src/features/canvas/` | `StationNodeCard.tsx`, `CanvasEdgeLayer.tsx`, `CanvasToolbar.tsx`, `CanvasContextMenu.tsx`, `QuickAddStationPopover.tsx`, `CanvasMinimap.tsx`, `useCanvasViewport.ts`, `useCanvasMarquee.ts`, `canvasGeometry.ts` (node dimensions, port anchor math, obstacle-aware inter-row edge routing, hit testing), `alignmentGuides.ts` (magnetic snap math), `canvasClipboard.ts` (subgraph copy/paste preserving internal edges). |
| `src/features/editor/` | `SidebarMcpSection.tsx`, `SidebarFilesSection.tsx` — modular left-sidebar drawers for MCP servers and binary files. |
| `src/features/inspector/` | `StationInspectorView.tsx`, `EdgeInspectorView.tsx`, `WorkflowSettingsView.tsx`, `WorkflowPreviewPane.tsx`. |
| `src/features/library/` | `McpServersSection.tsx`, `BinaryFilesSection.tsx`, `DefinitionPreviewModal.tsx`, `SkillAttachmentsPanel.tsx`. |
| `src/features/workflows/` | `WorkspacesListView.tsx`, `MergedExportPreviewModal.tsx` — workspace directory cards and merged bundle export preview. |
| `src/features/workspaces/` | `WorkspaceWizardView.tsx`, `WorkspaceSettingsTab.tsx` — modular Workspace creation wizard and settings controls. |
| `src/features/mcp/` | `mcpCompatibility.ts`, `mcpHelpers.ts`, `mcpSerializer.ts`, `mcpTemplates.ts`, `mcpValidation.ts` — dual-format MCP JSON parsing, validation, and conversion across OpenCode, VS Code / GitHub Copilot, and Claude Code. |
| `src/features/security/` | `NetworkPolicySettings.tsx` — browser-local advisory air-gapped network allowlist configuration. |
| `src/features/skillCatalog/` | `SkillCatalogSettings.tsx`, `skillCatalog.ts`, `skillCatalogStore.ts` — external HTTP skill catalog registration, discovery, and one-click import. |
| `src/features/apiKeys/` | `ApiSyncSettings.tsx` — UI for minting, viewing metadata of, and revoking scoped `ps_live_*` API keys plus synchronizer examples. |

### 4. State Management & Hooks (`src/state/`, `src/hooks/`)

PipeSpec separates authentication, domain state, undo/redo history, UI chrome state, and persistence into clean layers:

| Module | Role |
| --- | --- |
| `src/state/AuthContext.tsx` | Subscribes to Firebase `onAuthStateChanged`, exposes `user`, `authReady`, `authBusy`, `authError`, `signInWithGoogle()`, and `signOutUser()`. |
| `src/state/WorkspaceContext.tsx` | Central domain provider composing `useLibraryHandlers.ts`, `useCanvasHandlers.ts`, and `useWorkflowCollectionHandlers.ts`, exposing narrow hooks (`useUiChrome`, `useCatalog`, `useEditorGraph`) alongside the `useWorkspace` facade, with cached selectors (`lintReport`, `generatedMarkdown`). |
| `src/state/uiReducer.ts` | Pure reducer for transient UI state: `activeView`, `workspacePage` (`list \| detail \| create`), `panelLayout`, `selectedStationId`, `selectedEdgeId`, `activeDrawer`, `activeModal`, `activePopover`, `snapToGridEnabled`, `resolveVariables`, `focusRequest`, `zoomCommand`, and toast `notice`. |
| `src/utils/historyReducer.ts` | Pure immutable undo/redo stack (`past`, `present`, `future`) with transaction batching (`beginHistoryTransaction` / `updateHistoryTransaction` / `endHistoryTransaction`) so continuous drags and keyboard nudges collapse into a single undo entry. |
| `src/hooks/useWorkspacePersistence.ts` | Persists the active local draft workflow, theme (`light`/`dark`), selected export harness, and panel layout to `localStorage`. |
| `src/hooks/useCloudWorkspaceSync.ts` | Loads the public catalog (`GET /api/v1/catalog`), tracks contributor permissions (`canEdit*` / `canDelete*`), and executes authenticated PostgreSQL writes via `catalogApiClient.ts` and `binaryFileApiClient.ts`. |
| `src/hooks/useEditorShortcuts.ts` | Global keyboard shortcut handler (`Ctrl/Cmd+K`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, arrow nudging, `Delete`/`Backspace`, zoom shortcuts). |
| `src/hooks/useTouchDrag.ts` | Pointer/touch drag-and-drop fallback for assigning definitions on touch devices. |

### 5. Pure Utilities & Compilation Engine (`src/utils/`)

Most domain logic is framework-agnostic TypeScript with co-located `*.test.ts` unit test suites:

- **Compilers & Exporters**: `workflowGenerator.ts`, `harnessPresets.ts`, `harnessRegistry.ts`, `multiWorkflowExporter.ts`, `zipExporter.ts`
- **Validators & Analyzers**: `pipelineLinter.ts`, `frontmatterValidator.ts`, `stationFrontmatter.ts`, `artifactContracts.ts`, `workflowVariables.ts`, `workflowPolicies.ts`, `networkPolicy.ts`, `mcpConfig.ts`, `binaryFiles.ts`, `skillAttachments.ts`
- **Importers & Migrations**: `bundleImporter.ts`, `skillPackageUpload.ts`, `markdownParser.ts`, `workspaceMigrations.ts`, `workspaceStore.ts`, `catalogSerializer.ts` *(pure wire-format validator/serializer used by PostgreSQL & backups)*
- **Editor Helpers**: `bulkStations.ts`, `workflowDirtyState.ts` *(deterministic unpublished-changes diffing against published snapshots)*, `commandPalette.ts`, `droppedBinaryFiles.ts`, `collectionLink.ts`, `workflowCollectionFilters.ts`, `workflowDefaults.ts`, `tagColors.ts`, `tourStorage.ts`
- **HTTP API Clients**: `catalogApiClient.ts`, `binaryFileApiClient.ts`, `apiKeyClient.ts`

### 6. Backend Server & Database (`src/server/`, `src/middleware/`, `src/db/`, `src/lib/`)

| File | Responsibility |
| --- | --- |
| `src/lib/firebase-admin.ts` | Initializes `firebase-admin` `adminAuth` (reads `FIREBASE_PROJECT_ID` or `firebase-applet-config.json`) for server-side ID token verification. |
| `src/middleware/auth.ts` | Provides `verifyOptionalReadAuth`, `requirePrincipal({ scope, firebaseOnly })`, and `requireAuth`. Validates either `ps_live_*` SHA-256 API keys or Firebase ID tokens (`email_verified === true`), auto-provisions rows in `users`, and stamps `last_used_at` on API keys. |
| `src/server/catalogV1Routes.ts` & `src/server/routes/*` | Composes the `/api/v1/*` router from domain sub-routers (`syncRoutes.ts`, `definitionsRoutes.ts`, `mcpServersRoutes.ts`, `workflowsRoutes.ts`, `collectionsRoutes.ts`, `skillCatalogsRoutes.ts`, `routeHelpers.ts`). |
| `src/server/binaryFileRoutes.ts` | Multipart binary uploads (`multer`, 10 MB memory limit), metadata patching, deletion, and sandboxed raw downloads (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`). |
| `src/server/apiKeyRoutes.ts` | Firebase-only routes (`GET`, `POST`, `DELETE`) for personal scoped API keys. |
| `src/server/demoSkillCatalog.ts` | Dev-only CORS-enabled mock HTTP skill catalog at `/api/demo-skill-catalog/` for testing the Skills Catalog feature locally. |
| `src/server/*Helpers.ts` | Pure helper modules (`catalogApiHelpers.ts`, `apiKeysHelpers.ts`, `binaryFileApiHelpers.ts`) isolated for unit testing. |
| `src/db/index.ts` | Singleton `pg.Pool` + Drizzle ORM `db` instance (`max: 10`, `connectionTimeoutMillis: 15000`). |
| `src/db/schema.ts` | Authoritative Drizzle PostgreSQL schema defining all 9 tables and relations. |
| `src/db/catalog.ts`, `src/db/repos/*`, `src/db/binaryFiles.ts`, `src/db/apiKeys.ts`, `src/db/users.ts` | Domain data-access repositories (`definitions.ts`, `mcpServers.ts`, `workflows.ts`, `collections.ts`, `skillCatalogs.ts`, `syncEvents.ts`, `snapshot.ts`, `shared.ts`) re-exported through `src/db/catalog.ts`, with canonical `content_hash` calculation and transactional `sync_events` logging. |
| `src/db/drizzle.config.ts` | Drizzle Kit configuration pointing to `src/db/schema.ts`. |

---

## Native Node.js TypeScript Module Boundary

In development, the server runs via `tsx server.ts`, which resolves extensionless TypeScript imports transparently. In **production (Cloud Run)**, however, `package.json` executes **`node server.ts`** directly using Node.js native TypeScript type-stripping.

Because Node.js native ESM resolution does **not** append `.ts` extensions automatically:

- **Invariant:** Every relative `import` reachable from `server.ts`—including `src/server/*`, `src/middleware/*`, `src/db/*`, `src/lib/*`, and any shared pure modules in `src/utils/*` or `src/features/mcp/*` imported by the server—**must include an explicit `.ts` file extension** (e.g., `import { compileWorkflowBundle } from '../utils/harnessPresets.ts';`).
- Type-only imports (`import type ...`) are erased by Node.js, whereas runtime value imports without `.ts` will crash container startup with `ERR_MODULE_NOT_FOUND`.
- Frontend-only React components bundled by Vite do not require explicit extensions.

---

## Navigation

- [Documentation Plan](./PLAN.md)
- Next: [Data Types, Persistence & Database Schema](./data-types-and-schema.md)
