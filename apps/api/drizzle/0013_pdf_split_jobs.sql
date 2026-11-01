CREATE TABLE "pdf_split_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"status" varchar(16) DEFAULT 'uploading' NOT NULL,
	"original_filename" text DEFAULT '' NOT NULL,
	"pages_per_part" integer DEFAULT 50 NOT NULL,
	"page_count" integer DEFAULT 0 NOT NULL,
	"part_count" integer DEFAULT 0 NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"zip_bytes" integer DEFAULT 0 NOT NULL,
	"zip_storage_key" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pdf_split_jobs" ADD CONSTRAINT "pdf_split_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "pdf_split_jobs_user_created_idx" ON "pdf_split_jobs" USING btree ("user_id","created_at" DESC NULLS LAST);
