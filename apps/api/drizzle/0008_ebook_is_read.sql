ALTER TABLE "ebooks" ADD COLUMN "is_read" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "ebooks"
SET "is_read" = true
WHERE "page_count" > 0
  AND "current_page" >= "page_count";
