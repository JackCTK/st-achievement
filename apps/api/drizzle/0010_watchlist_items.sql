CREATE TABLE "watchlist_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"media_type" varchar(16) NOT NULL,
	"external_source" varchar(16) NOT NULL,
	"external_id" varchar(64) NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"original_title" text DEFAULT '' NOT NULL,
	"poster_url" text DEFAULT '' NOT NULL,
	"backdrop_url" text DEFAULT '' NOT NULL,
	"year" integer,
	"overview" text DEFAULT '' NOT NULL,
	"is_watched" boolean DEFAULT false NOT NULL,
	"watched_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "watchlist_items" ADD CONSTRAINT "watchlist_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "watchlist_items_user_source_id_unique" ON "watchlist_items" USING btree ("user_id","media_type","external_source","external_id");
--> statement-breakpoint
CREATE INDEX "watchlist_items_user_watched_idx" ON "watchlist_items" USING btree ("user_id","is_watched");
--> statement-breakpoint
CREATE INDEX "watchlist_items_user_media_idx" ON "watchlist_items" USING btree ("user_id","media_type");
--> statement-breakpoint
CREATE INDEX "watchlist_items_user_recent_idx" ON "watchlist_items" USING btree ("user_id","created_at" DESC NULLS LAST,"title");
