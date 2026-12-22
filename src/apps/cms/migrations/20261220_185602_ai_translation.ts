import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_post_translations_source" AS ENUM('ai', 'manual');
  CREATE TABLE "ai_keys" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"key_encrypted" varchar NOT NULL,
  	"hint" varchar,
  	"enabled" boolean DEFAULT true,
  	"last_used_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "post_translations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"post_id" integer NOT NULL,
  	"locale" varchar NOT NULL,
  	"title" varchar NOT NULL,
  	"excerpt" varchar,
  	"content" jsonb,
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"source" "enum_post_translations_source" DEFAULT 'manual',
  	"model" varchar,
  	"source_updated_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ai_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"model" varchar DEFAULT 'gemini-4-hydrogen' NOT NULL,
  	"source_locale" varchar DEFAULT 'en' NOT NULL,
  	"locales" jsonb DEFAULT '[]'::jsonb,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_keys_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "post_translations_id" integer;
  ALTER TABLE "post_translations" ADD CONSTRAINT "post_translations_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "ai_keys_name_idx" ON "ai_keys" USING btree ("name");
  CREATE INDEX "ai_keys_updated_at_idx" ON "ai_keys" USING btree ("updated_at");
  CREATE INDEX "ai_keys_created_at_idx" ON "ai_keys" USING btree ("created_at");
  CREATE INDEX "post_translations_post_idx" ON "post_translations" USING btree ("post_id");
  CREATE INDEX "post_translations_locale_idx" ON "post_translations" USING btree ("locale");
  CREATE INDEX "post_translations_updated_at_idx" ON "post_translations" USING btree ("updated_at");
  CREATE INDEX "post_translations_created_at_idx" ON "post_translations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_keys_fk" FOREIGN KEY ("ai_keys_id") REFERENCES "public"."ai_keys"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_post_translations_fk" FOREIGN KEY ("post_translations_id") REFERENCES "public"."post_translations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_ai_keys_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_keys_id");
  CREATE INDEX "payload_locked_documents_rels_post_translations_id_idx" ON "payload_locked_documents_rels" USING btree ("post_translations_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "ai_keys" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "post_translations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ai_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "ai_keys" CASCADE;
  DROP TABLE "post_translations" CASCADE;
  DROP TABLE "ai_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_keys_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_post_translations_fk";
  
  DROP INDEX "payload_locked_documents_rels_ai_keys_id_idx";
  DROP INDEX "payload_locked_documents_rels_post_translations_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_keys_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "post_translations_id";
  DROP TYPE "public"."enum_post_translations_source";`)
}
