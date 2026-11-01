ALTER TABLE "pdf_split_jobs" ADD COLUMN "library_folder_id" integer;
--> statement-breakpoint
ALTER TABLE "pdf_split_jobs" ADD COLUMN "library_ebook_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "pdf_split_jobs" ADD CONSTRAINT "pdf_split_jobs_library_folder_id_ebook_folders_id_fk" FOREIGN KEY ("library_folder_id") REFERENCES "public"."ebook_folders"("id") ON DELETE set null ON UPDATE no action;
