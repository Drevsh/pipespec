CREATE TABLE "auth_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_owner_id_users_uid_fk" FOREIGN KEY ("owner_id") REFERENCES "users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "users" ("uid", "email") VALUES ('admin', '')
ON CONFLICT ("uid") DO UPDATE SET "email" = '';--> statement-breakpoint
UPDATE "sync_events" SET "actor_id" = 'admin' WHERE "actor_id" <> 'admin';--> statement-breakpoint
WITH moved AS (
  UPDATE "definitions" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id", "content_hash"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "content_hash", "actor_id")
SELECT 'definition', "id", 'upsert', "content_hash", 'admin' FROM moved;--> statement-breakpoint
WITH moved AS (
  UPDATE "mcp_servers" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id", "content_hash"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "content_hash", "actor_id")
SELECT 'mcp_server', "id", 'upsert', "content_hash", 'admin' FROM moved;--> statement-breakpoint
WITH moved AS (
  UPDATE "workflows" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id", "content_hash"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "content_hash", "actor_id")
SELECT 'workflow', "id", 'upsert', "content_hash", 'admin' FROM moved;--> statement-breakpoint
WITH moved AS (
  UPDATE "workflow_collections" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id", "content_hash"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "content_hash", "actor_id")
SELECT 'workflow_collection', "id", 'upsert', "content_hash", 'admin' FROM moved;--> statement-breakpoint
WITH moved AS (
  UPDATE "binary_files" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "actor_id")
SELECT 'binary_file', "id", 'upsert', 'admin' FROM moved;--> statement-breakpoint
WITH moved AS (
  UPDATE "skill_catalogs" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin'
  RETURNING "id"
)
INSERT INTO "sync_events" ("resource_type", "resource_id", "action", "actor_id")
SELECT 'skill_catalog', "id", 'upsert', 'admin' FROM moved;--> statement-breakpoint
UPDATE "api_keys" SET "owner_id" = 'admin' WHERE "owner_id" <> 'admin';--> statement-breakpoint
DELETE FROM "users" WHERE "uid" <> 'admin';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_admin_only" CHECK ("users"."uid" = 'admin');