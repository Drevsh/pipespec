# PipeSpec Shared Catalog Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants & Access Model

1. **Public Read Catalog (Zero PII)**: `/definitions/{definitionId}`, `/mcpServers/{serverId}`, `/workflows/{workflowId}`, and `/workflowCollections/{collectionId}` store publicly usable stations, AI agents, skills, workflow policies, MCP server configs, workflows, and curated workflow collections. Zero PII (no email, phone, or address) is stored in any document.
2. **Explicit Visibility Gate**: Every catalog document must have `visibility == 'public'`. Both `allow get` and `allow list` explicitly evaluate `existing().visibility == 'public'` (no blanket `allow read: if true;`), requiring client queries to filter with `where('visibility', '==', 'public')`.
3. **Verified Authenticated Writes Only**: Unauthenticated visitors cannot create, update, or delete any document. Creating a new definition, MCP server, workflow, or workflow collection requires `request.auth != null && request.auth.token.email_verified == true` and `incoming().ownerId == request.auth.uid`.
4. **Contributor Ownership on Update & Delete**: Only the original verified contributor (`existing().ownerId == request.auth.uid`) can update or delete an existing catalog entry. `ownerId`, `id`, `visibility`, and `createdAt` are strictly immutable.
5. **Strict Keys, Path Hardening, Volumetric Bounds, and Temporal Integrity**: Every collection enforces `isValidId()` on single-doc operations, exact `keys().hasAll(...) && keys().hasOnly(...)`, action-based `affectedKeys().hasOnly(...)` on update, bounded strings/arrays (including required non-empty `name` and `workflowIds` on workflow collections), and `request.time` server timestamps.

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
