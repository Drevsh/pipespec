import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  CanvasAnnotations,
  CanvasStation,
  PipelineEdge,
  SkillAttachedFile,
  WorkflowVariable,
} from '../types/pipeline.ts';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  check('users_admin_only', sql`${table.uid} = 'admin'`),
]);

export const authSessions = pgTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => users.uid, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
});

export const binaryFiles = pgTable('binary_files', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  filename: text('filename').notNull(),
  description: text('description').notNull().default(''),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  sizeBytes: integer('size_bytes').notNull(),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  content: bytea('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const definitions = pgTable('definitions', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  filename: text('filename').notNull(),
  description: text('description').notNull().default(''),
  content: text('content').notNull().default(''),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  inputs: jsonb('inputs').$type<string[]>().notNull().default([]),
  outputs: jsonb('outputs').$type<string[]>().notNull().default([]),
  mandatory: boolean('mandatory').notNull().default(false),
  attachedFiles: jsonb('attached_files').$type<SkillAttachedFile[]>().notNull().default([]),
  contentHash: text('content_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mcpServers = pgTable('mcp_servers', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  opencodeJson: text('opencode_json').notNull().default(''),
  githubJson: text('github_json').notNull().default(''),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  contentHash: text('content_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workflows = pgTable('workflows', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  executionNotes: text('execution_notes').notNull().default(''),
  targetHarness: text('target_harness').notNull().default('opencode'),
  globalAgentIds: jsonb('global_agent_ids').$type<string[]>().notNull().default([]),
  globalSkillIds: jsonb('global_skill_ids').$type<string[]>().notNull().default([]),
  globalBinaryFileIds: jsonb('global_binary_file_ids').$type<string[]>().notNull().default([]),
  mcpServerIds: jsonb('mcp_server_ids').$type<string[]>().notNull().default([]),
  workflowTemplateId: text('workflow_template_id').notNull().default(''),
  workflowPolicyIds: jsonb('workflow_policy_ids').$type<string[]>().notNull().default([]),
  inlineDefinitions: boolean('inline_definitions').notNull().default(false),
  variables: jsonb('variables').$type<WorkflowVariable[]>().notNull().default([]),
  networkPolicyJson: text('network_policy_json'),
  stations: jsonb('stations').$type<CanvasStation[]>().notNull().default([]),
  edges: jsonb('edges').$type<PipelineEdge[]>().notNull().default([]),
  canvasAnnotations: jsonb('canvas_annotations')
    .$type<CanvasAnnotations>()
    .notNull()
    .default({ phaseFrames: [], stickyNotes: [] }),
  clientUpdatedAt: text('client_updated_at').notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workflowCollections = pgTable('workflow_collections', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  workflowIds: jsonb('workflow_ids').$type<string[]>().notNull().default([]),
  extraMcpServerIds: jsonb('extra_mcp_server_ids').$type<string[]>().notNull().default([]),
  extraSkillIds: jsonb('extra_skill_ids').$type<string[]>().notNull().default([]),
  extraAgentIds: jsonb('extra_agent_ids').$type<string[]>().notNull().default([]),
  fileIds: jsonb('file_ids').$type<string[]>().notNull().default([]),
  preferredHarness: text('preferred_harness').notNull().default('auto'),
  clientUpdatedAt: text('client_updated_at').notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const skillCatalogs = pgTable('skill_catalogs', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const apiKeys = pgTable('api_keys', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  keyPrefix: text('key_prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  scopes: jsonb('scopes').$type<string[]>().notNull().default(['read:catalog']),
  expiresAt: timestamp('expires_at'),
  lastUsedAt: timestamp('last_used_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const syncEvents = pgTable('sync_events', {
  revision: serial('revision').primaryKey(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull(),
  action: text('action').notNull(),
  contentHash: text('content_hash'),
  actorId: text('actor_id').notNull(),
  occurredAt: timestamp('occurred_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  binaryFiles: many(binaryFiles),
  definitions: many(definitions),
  mcpServers: many(mcpServers),
  workflows: many(workflows),
  workflowCollections: many(workflowCollections),
  skillCatalogs: many(skillCatalogs),
  apiKeys: many(apiKeys),
}));

export const binaryFilesRelations = relations(binaryFiles, ({ one }) => ({
  owner: one(users, {
    fields: [binaryFiles.ownerId],
    references: [users.uid],
  }),
}));

export const definitionsRelations = relations(definitions, ({ one }) => ({
  owner: one(users, {
    fields: [definitions.ownerId],
    references: [users.uid],
  }),
}));

export const mcpServersRelations = relations(mcpServers, ({ one }) => ({
  owner: one(users, {
    fields: [mcpServers.ownerId],
    references: [users.uid],
  }),
}));

export const workflowsRelations = relations(workflows, ({ one }) => ({
  owner: one(users, {
    fields: [workflows.ownerId],
    references: [users.uid],
  }),
}));

export const workflowCollectionsRelations = relations(workflowCollections, ({ one }) => ({
  owner: one(users, {
    fields: [workflowCollections.ownerId],
    references: [users.uid],
  }),
}));

export const skillCatalogsRelations = relations(skillCatalogs, ({ one }) => ({
  owner: one(users, {
    fields: [skillCatalogs.ownerId],
    references: [users.uid],
  }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  owner: one(users, {
    fields: [apiKeys.ownerId],
    references: [users.uid],
  }),
}));
