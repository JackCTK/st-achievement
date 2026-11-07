CREATE TABLE "watchlist_season_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"watchlist_item_id" integer NOT NULL,
	"season_number" integer NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"episode_count" integer,
	"air_date" text DEFAULT '' NOT NULL,
	"is_watched" boolean DEFAULT false NOT NULL,
	"watched_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "watchlist_season_progress" ADD CONSTRAINT "watchlist_season_progress_watchlist_item_id_watchlist_items_id_fk" FOREIGN KEY ("watchlist_item_id") REFERENCES "public"."watchlist_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "watchlist_season_item_number_unique" ON "watchlist_season_progress" USING btree ("watchlist_item_id","season_number");
--> statement-breakpoint
CREATE INDEX "watchlist_season_item_idx" ON "watchlist_season_progress" USING btree ("watchlist_item_id");
