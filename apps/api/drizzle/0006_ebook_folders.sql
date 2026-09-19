CREATE TABLE "ebook_folders" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ebook_folders_user_name_unique" UNIQUE("user_id","name")
);
--> statement-breakpoint
ALTER TABLE "ebook_folders" ADD CONSTRAINT "ebook_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ebooks" ADD COLUMN "folder_id" integer;
--> statement-breakpoint
ALTER TABLE "ebooks" ADD CONSTRAINT "ebooks_folder_id_ebook_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."ebook_folders"("id") ON DELETE cascade ON UPDATE no action;
