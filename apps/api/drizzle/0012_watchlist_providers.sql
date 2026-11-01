ALTER TABLE "watchlist_items" ADD COLUMN "providers_json" text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE "watchlist_items" ADD COLUMN "providers_region" varchar(8) DEFAULT 'TH' NOT NULL;
