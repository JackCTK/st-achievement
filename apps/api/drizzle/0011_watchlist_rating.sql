ALTER TABLE "watchlist_items" ADD COLUMN "rating" numeric(3, 1);
--> statement-breakpoint
ALTER TABLE "watchlist_items" ADD COLUMN "rating_count" integer;
