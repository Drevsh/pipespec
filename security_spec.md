# PipeSpec Shared Catalog Firestore Security Specification (Phase 0 TDD)

## Workflow policies

Workflow policy definitions in the shared Library can be assigned together. Marking a policy mandatory automatically assigns it to workflows on creation, import and export; it cannot be removed while mandatory. Existing workflows also pick up mandatory policies when displayed or exported. Unmarking a policy leaves existing assignments in place until removed. Policies are advisory instructions, not enforcement. Mandatory status is shared publicly with the policy, so any contributor who can edit their own policy can make it mandatory for users of the shared catalog.

Single-workflow bundles preserve policy assignments and mandatory status in `pipeline.json` and policy Markdown. Older workflows with a single policy are migrated on load. Multi-workflow bundle import remains unsupported.

## Workflow network policies

The Security tab configures one browser-local advisory network policy for every workflow export. It starts with an empty allowlist (deny all network calls), and takes precedence over any older per-workflow policy. It is not network enforcement. Air-gapped execution requires independent controls covering the harness, tools, MCP servers, and subprocesses. IP/port filtering alone does not enforce HTTP paths or methods. PipeSpec itself may use cloud services; this policy does not make the editor offline.

Destination ports are optional. An omitted port permits any port on the specified host and protocol; specify a port to restrict it.

When an enabled network policy is exported with OpenCode configuration, the generated OpenCode V2 configuration denies web fetch by default and allows exact URLs for HTTP or HTTPS destinations permitting GET. For destinations with no specified port, OpenCode permits only URLs that omit the port; explicitly ported URLs remain allowed by the advisory policy but require another tool. Web search, browser and Code Mode remain denied. OpenCode URL rules do not enforce HTTP methods, redirects, shell commands, MCP servers or other processes; an independently enforced execution boundary is still required. A merged export with differing workflow policies denies all web fetches if any policy is enabled.

Exports, including workspace backups, contain the shared policy and its destinations; do not put credentials in the policy or share sensitive hostnames unintentionally. The browser-local policy is not synchronized to the public catalog, and importing a backup does not replace the browser-local policy. Previously saved per-workflow policies remain part of those workflows, and published workflows are publicly readable. Multi-workflow bundle import is not supported.

## HTTP skill catalogs

Settings lists public catalog URLs in Firestore. Verified contributors can add URLs and remove their own; only the original contributor can update an imported skill. Import is manual and uses direct browser requests without credentials, so catalogs must allow CORS and redirects are not supported. URLs must not contain credentials, query parameters, or fragments; never publish secrets in a URL. An import downloads only the skill entry Markdown, reports omitted supporting files, and does not import scripts or references. Review imported instructions before using them. Security network policy is advisory for workflow execution and does not govern the editor's catalog requests.

Deploy the updated Firestore rules before using the shared `skillCatalogs` collection.

For local testing, `npm run dev` serves a public, CORS-enabled demo catalog at `http://localhost:3000/api/demo-skill-catalog/` (or the configured development port). It is not served in production.

## 1. Data Invariants & Access Model

1. **Public Read Catalog (Zero PII)**: `/definitions/{definitionId}`, `/mcpServers/{serverId}`, `/workflows/{workflowId}`, `/binaryFiles/{fileId}`, and `/workflowCollections/{collectionId}` store publicly usable stations, AI agents, skills, workflow policies, MCP server configs, workflows, binary/reference file metadata, and curated workflow collections. Zero PII (no email, phone, or address) is stored in any document.
2. **Explicit Visibility Gate**: Every catalog document must have `visibility == 'public'`. Both `allow get` and `allow list` explicitly evaluate `existing().visibility == 'public'` (no blanket `allow read: if true;`), requiring client queries to filter with `where('visibility', '==', 'public')`.
3. **Verified Authenticated Writes Only**: Unauthenticated visitors cannot create, update, or delete any document. Creating a new definition, MCP server, workflow, binary file record, or workflow collection requires `request.auth != null && request.auth.token.email_verified == true` and `incoming().ownerId == request.auth.uid`.
4. **Contributor Ownership on Update & Delete**: Only the original verified contributor (`existing().ownerId == request.auth.uid`) can update or delete an existing catalog entry. `ownerId`, `id`, `visibility`, `storagePath`, `sizeBytes`, and `createdAt` are strictly immutable on binary file metadata.
5. **Strict Keys, Path Hardening, Volumetric Bounds, and Temporal Integrity**: Every collection enforces `isValidId()` on single-doc operations, exact `keys().hasAll(...) && keys().hasOnly(...)`, action-based `affectedKeys().hasOnly(...)` on update, bounded strings/arrays (including 10 MB `sizeBytes <= 10485760`, scoped `public_files/{uid}/{fileId}/` storagePath, HTTPS-only `downloadUrl`), and `request.time` server timestamps.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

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
