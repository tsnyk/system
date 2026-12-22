import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_git_remotes_last_status" AS ENUM('success', 'unchanged', 'error');
  CREATE TABLE "git_remotes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"branch" varchar DEFAULT 'main' NOT NULL,
  	"username" varchar,
  	"token_encrypted" varchar,
  	"author_name" varchar,
  	"author_email" varchar,
  	"include_posts" boolean DEFAULT true,
  	"include_pages" boolean DEFAULT true,
  	"include_taxonomies" boolean DEFAULT true,
  	"include_media" boolean DEFAULT false,
  	"include_settings" boolean DEFAULT true,
  	"last_backup_at" timestamp(3) with time zone,
  	"last_status" "enum_git_remotes_last_status",
  	"last_message" varchar,
  	"last_commit" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "git_remotes_id" integer;
  CREATE UNIQUE INDEX "git_remotes_name_idx" ON "git_remotes" USING btree ("name");
  CREATE INDEX "git_remotes_updated_at_idx" ON "git_remotes" USING btree ("updated_at");
  CREATE INDEX "git_remotes_created_at_idx" ON "git_remotes" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_git_remotes_fk" FOREIGN KEY ("git_remotes_id") REFERENCES "public"."git_remotes"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_git_remotes_id_idx" ON "payload_locked_documents_rels" USING btree ("git_remotes_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "git_remotes" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "git_remotes" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_git_remotes_fk";
  
  DROP INDEX "payload_locked_documents_rels_git_remotes_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "git_remotes_id";
  DROP TYPE "public"."enum_git_remotes_last_status";`)
}
