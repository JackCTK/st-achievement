ALTER TABLE "ebooks" ADD COLUMN "kind" varchar(16) DEFAULT 'pdf' NOT NULL;--> statement-breakpoint
CREATE TABLE "ebook_images" (
	"id" serial PRIMARY KEY NOT NULL,
	"ebook_id" integer NOT NULL,
	"sort_order" integer NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" varchar(128) NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ebook_images" ADD CONSTRAINT "ebook_images_ebook_id_ebooks_id_fk" FOREIGN KEY ("ebook_id") REFERENCES "public"."ebooks"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ebook_images" ADD CONSTRAINT "ebook_images_ebook_sort_unique" UNIQUE("ebook_id","sort_order");
