# Project Structure & Architecture

PipeSpec is a full-stack TypeScript application composed of a **React + Vite Single-Page Application (SPA)** and an **Express REST API server** backed by **PostgreSQL (Cloud SQL)** via **Drizzle ORM**, with a single local **admin account** and PostgreSQL-backed sessions.

PipeSpec authors, validates, and compiles declarative AI agentic pipeline specifications (`WORKFLOW.md`, agent/skill/station Markdown files, MCP JSON configs, and binary assets) into ready-to-run harness bundles. It does **not** execute AI pipelines itself.

---

## High-Level System Architecture

```text
+-------------------------------------------------------------------------+
|                           Browser SPA (React 19)                        |
|  TopBar | EditorWorkspace | LibraryManagerView | WorkflowsView          |
|  WorkspaceEditor | Settings (General / Security / Skills / API & Sync)  |
|                                                                         |
|  State Layer:                                                           |
|   - AuthContext (admin password sign-in, expiring Bearer sessions)      |
|   - WorkspaceContext (undo/redo historyReducer, uiReducer, preferences) |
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
|   - requirePrincipal / requireAuth  (admin session OR API key)         |
|                                                                         |
|  Routers:                                                               |
|   - /api/v1/*                (catalogV1Routes.ts — CRUD, sync, bundles) |
|   - /api/auth/*             (authRoutes.ts - login/session/logout)     |
|   - /api/v1/api-keys         (apiKeyRoutes.ts - session-only key mgmt)  |
|   - /api/v1/binary-files     (binaryFileRoutes.ts — multipart + blob)   |
|   - /api/binary-files        (legacy alias to binaryFileRoutes.ts)      |
|   - /api/demo-skill-catalog  (dev-only mock HTTP skill catalog)         |
|   - Vite middleware (dev) / express.static('dist') (production)         |
+-------------------+-----------------------------------+-----------------+
                    |
        Drizzle ORM (pg Pool)
                    |
                    v
      +---------------------------+
      |   PostgreSQL / Cloud SQL  |
      |   10 tables, including    |
      |   auth_sessions and       |
      |   sync_events audit log   |
      +---------------------------+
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
├── firebase-applet-config.json      # Legacy Firebase config (historical reference)
├── drizzle/                         # Generated Drizzle SQL migrations & metadata journal
│   ├── 0000_workspace_schema.sql
│   ├── 0001_workspace_agents.sql
│   ├── 0002_admin_account.sql
│   ├── 0003_skill_attached_files.sql
│   ├── 0004_canvas_annotations.sql
│   └── meta/
├── docs/                            # Project technical docs & user handbook (this folder)
└── src/
    ├── main.tsx                     # React DOM root mount (ErrorBoundary -> Auth -> Workspace -> App)
    ├── App.tsx                      # Top-level view switcher, URL ?collection= loader, EditorTour
    ├── index.css                    # Global Tailwind v4 stylesheet & theme tokens
    ├── types/                       # Shared domain TypeScript interfaces
    ├── data/                        # Built-in starter definitions, presets, and starter MCP servers
    ├── state/                       # React contexts & UI state reducer
    ├── hooks/                       # Side-effect hooks (persistence, cloud sync, shortcuts, touch drag)
    ├── components/                  # Top-level views, modals, popovers, and shared UI primitives
    ├── features/                    # Domain-grouped UI and feature modules
    ├── utils/                       # Pure compilers, linters, validators, importers, API clients
    ├── server/                      # Express route factories & server-side helpers
    ├── middleware/                  # Express authentication & scope-enforcement middleware
    └── db/                          # Drizzle schema, repositories, sessions & admin migration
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
| `src/features/canvas/` | `StationNodeCard.tsx`, `CanvasEdgeLayer.tsx`, `CanvasAnnotationsLayer.tsx` (phase-frame bounds and sticky-note cards), `CanvasToolbar.tsx` *(with grouped `View` display-options popover)*, `CanvasContextMenu.tsx`, `QuickAddStationPopover.tsx`, `CanvasMinimap.tsx`, `useCanvasViewport.ts`, `useCanvasMarquee.ts`, `canvasGeometry.ts` (node dimensions, port anchor math, obstacle-aware inter-row edge routing, hit testing), `alignmentGuides.ts` (magnetic snap math), `canvasClipboard.ts` (subgraph copy/paste preserving internal edges). |
| `src/features/definitionEditors/` | Station, agent, skill, and policy editor tabs, shared editor controls, `OpenEditorTabsBar.tsx` *(distinct workspace anchor tab + bulk `Close other tabs` / `Close all tabs` menu)*, tab state helpers, and the editor workspace. Tabs default to Source view unless an initial preview is requested. |
| `src/features/editor/` | `SidebarMcpSection.tsx`, `SidebarFilesSection.tsx` — modular left-sidebar drawers for MCP servers and binary files. |
| `src/features/inspector/` | `StationInspectorView.tsx`, `EdgeInspectorView.tsx`, `WorkflowSettingsView.tsx` *(collapsible Metadata, Global Attachments, Variables, and Execution Instructions sections)*, `WorkflowPreviewPane.tsx`. |
| `src/features/library/` | `McpServersSection.tsx`, `BinaryFilesSection.tsx`, `DefinitionPreviewModal.tsx`, `SkillAttachmentsPanel.tsx`. |
| `src/features/workflows/` | `WorkspacesListView.tsx`, `MergedExportPreviewModal.tsx` — workspace directory cards and merged bundle export preview. |
| `src/features/workspaces/` | `WorkspaceWizardView.tsx`, `WorkspaceSettingsTab.tsx` — modular Workspace creation wizard and settings controls. |
| `src/features/mcp/` | `mcpCompatibility.ts`, `mcpHelpers.ts`, `mcpSerializer.ts`, `mcpTemplates.ts`, `mcpValidation.ts` — dual-format MCP JSON parsing, validation, and conversion across OpenCode, VS Code / GitHub Copilot, and Claude Code. |
| `src/features/settings/` | `GeneralSettings.tsx` — browser-local Appearance (`System` / `Light` / `Dark`), Default Target Harness, Canvas Defaults, and Reset Local Preferences & Tour settings. |
| `src/features/security/` | `NetworkPolicySettings.tsx` — browser-local advisory air-gapped network allowlist configuration. |
| `src/features/skillCatalog/` | `SkillCatalogSettings.tsx`, `skillCatalog.ts`, `skillCatalogStore.ts` — external HTTP skill catalog registration, discovery, and one-click import. |
| `src/features/apiKeys/` | `ApiSyncSettings.tsx` — sub-tabbed (`CLI Downloader`, `API Keys`, `Sync & REST API`) UI for served download scripts, scoped `ps_live_*` API keys, synchronizer examples, and a collapsible REST endpoint reference. |

### 4. State Management & Hooks (`src/state/`, `src/hooks/`)

PipeSpec separates authentication, domain state, undo/redo history, UI chrome state, and persistence into clean layers:

| Module | Role |
| --- | --- |
| `src/state/AuthContext.tsx` | Restores admin sessions and renders the password login dialog; exposes `user`, `authReady`, `authBusy`, `authError`, `requestSignIn()`, and `signOutUser()`. |
| `src/state/WorkspaceContext.tsx` | Central domain provider composing `useLibraryHandlers.ts`, `useCanvasHandlers.ts`, and `useWorkflowCollectionHandlers.ts`, exposing narrow hooks (`useUiChrome`, `useCatalog`, `useEditorGraph`) alongside the `useWorkspace` facade, with cached selectors (`lintReport`, `generatedMarkdown`). |
| `src/state/uiReducer.ts` | Pure reducer for transient UI state: `activeView`, `workspacePage` (`list \| detail \| create`), `panelLayout`, `selectedStationId`, `selectedEdgeId`, `activeDrawer`, `activeModal`, `activePopover`, `snapToGridEnabled`, `resolveVariables`, `focusRequest`, `zoomCommand`, and toast `notice`. |
| `src/utils/historyReducer.ts` | Pure immutable undo/redo stack (`past`, `present`, `future`) with transaction batching (`beginHistoryTransaction` / `updateHistoryTransaction` / `endHistoryTransaction`) so continuous drags and keyboard nudges collapse into a single undo entry. |
| `src/hooks/useWorkspacePersistence.ts` | Persists the active local draft workflow, theme (`light`/`dark`), selected export harness, and panel layout to `localStorage`. |
| `src/hooks/useCloudWorkspaceSync.ts` | Loads the public catalog (`GET /api/v1/catalog`), tracks contributor permissions (`canEdit*` / `canDelete*`), and executes authenticated PostgreSQL writes via `catalogApiClient.ts` and `binaryFileApiClient.ts`. |
| `src/hooks/useEditorShortcuts.ts` | Global keyboard shortcut handler (`Ctrl/Cmd+K`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, arrow nudging, `Delete`/`Backspace`, zoom shortcuts). |
| `src/hooks/useTouchDrag.ts` | Pointer/touch drag-and-drop fallback for assigning definitions on touch devices. |

### 5. Pure Utilities & Compilation Engine (`src/utils/`)

Most domain logic is framework-agnostic TypeScript with co-located `*.test.ts` unit test suites:

- **Compilers & Exporters**: `workflowGenerator.ts`, `workflowMermaid.ts`, `harnessPresets.ts`, `harnessRegistry.ts`, `multiWorkflowExporter.ts`, `zipExporter.ts`
- **Validators & Analyzers**: `pipelineLinter.ts`, `frontmatterValidator.ts`, `stationFrontmatter.ts`, `artifactContracts.ts`, `workflowVariables.ts`, `workflowPolicies.ts`, `networkPolicy.ts`, `mcpConfig.ts`, `binaryFiles.ts`, `skillAttachments.ts`
- **Importers & Migrations**: `bundleImporter.ts`, `skillPackageUpload.ts`, `markdownParser.ts`, `workspaceMigrations.ts`, `workspaceStore.ts`, `catalogSerializer.ts` *(pure wire-format validator/serializer used by PostgreSQL & backups)*
- **Editor Helpers**: `bulkStations.ts`, `canvasAnnotations.ts` *(phase-frame & sticky-note creation, normalization, and pruning)*, `workflowDirtyState.ts` *(deterministic unpublished-changes diffing against published snapshots)*, `workspaceCliCommands.ts` *(Bash/PowerShell terminal command builders for Workspaces and published single workflows)*, `userPreferences.ts` *(theme mode, default target harness, and canvas defaults persistence)*, `commandPalette.ts`, `droppedBinaryFiles.ts`, `collectionLink.ts`, `workflowCollectionFilters.ts`, `workflowDefaults.ts`, `tagColors.ts`, `tourStorage.ts`
- **HTTP API Clients**: `catalogApiClient.ts`, `binaryFileApiClient.ts`, `apiKeyClient.ts`

### 6. Backend Server & Database (`src/server/`, `src/middleware/`, `src/db/`)

| File | Responsibility |
| --- | --- |
| `src/server/authRoutes.ts` | Admin password login, session restoration and logout; HttpOnly cookies and expiring hashed sessions. |
| `src/middleware/auth.ts` | Provides `verifyOptionalReadAuth`, `requirePrincipal({ scope, sessionOnly })`, and `requireAuth`. Validates admin sessions or admin-owned `ps_live_*` SHA-256 API keys and stamps `last_used_at` on API keys. |
| `src/server/catalogV1Routes.ts` & `src/server/routes/*` | Composes the `/api/v1/*` router from domain sub-routers (`syncRoutes.ts`, `definitionsRoutes.ts`, `mcpServersRoutes.ts`, `workflowsRoutes.ts`, `collectionsRoutes.ts`, `skillCatalogsRoutes.ts`, `routeHelpers.ts`). |
| `src/server/binaryFileRoutes.ts` | Multipart binary uploads (`multer`, 10 MB memory limit), metadata patching, deletion, and sandboxed raw downloads (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`). |
| `src/server/apiKeyRoutes.ts` | Admin-session-only routes (`GET`, `POST`, `DELETE`) for scoped API keys. |
| `src/server/demoSkillCatalog.ts` | Dev-only CORS-enabled mock HTTP skill catalog at `/api/demo-skill-catalog/` for testing the Skills Catalog feature locally. |
| `src/server/workspaceScriptGenerator.ts` | Generates served interactive and flag-driven Bash (`/scripts/download-workspace.sh`) and PowerShell (`/scripts/download-workspace.ps1`) downloader scripts supporting both Workspaces and single published workflows (`--workflow` / `-Workflow`). |
| `src/server/*Helpers.ts` | Pure helper modules (`catalogApiHelpers.ts`, `apiKeysHelpers.ts`, `binaryFileApiHelpers.ts`) isolated for unit testing. |
| `src/db/index.ts` | Singleton `pg.Pool` + Drizzle ORM `db` instance (`max: 10`, `connectionTimeoutMillis: 15000`). |
| `src/db/schema.ts` | Authoritative Drizzle PostgreSQL schema defining all 10 tables and relations. |
| `src/db/catalog.ts`, `src/db/repos/*`, `src/db/binaryFiles.ts`, `src/db/apiKeys.ts`, `src/db/authSessions.ts` | Domain data-access repositories re-exported through `src/db/catalog.ts`, with session storage, canonical `content_hash` calculation and transactional `sync_events` logging. |
| `src/db/migrateAdmin.ts` | Transactional admin provisioning and ownership transfer with data-preservation verification. |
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
