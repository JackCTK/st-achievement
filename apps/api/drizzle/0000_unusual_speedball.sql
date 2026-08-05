CREATE TABLE "achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"app_id" integer NOT NULL,
	"api_name" varchar(255) NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon_url" text DEFAULT '' NOT NULL,
	"icon_gray_url" text DEFAULT '' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"global_percent" numeric(6, 3),
	CONSTRAINT "achievements_app_api_unique" UNIQUE("app_id","api_name")
);
--> statement-breakpoint
CREATE TABLE "tracked_games" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"app_id" integer NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"header_image" text DEFAULT '' NOT NULL,
	"playtime_minutes" integer DEFAULT 0 NOT NULL,
	"last_played_at" timestamp with time zone,
	"achievements_unlocked" integer DEFAULT 0 NOT NULL,
	"achievements_total" integer DEFAULT 0 NOT NULL,
	"completion_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracked_games_user_app_unique" UNIQUE("user_id","app_id")
);
--> statement-breakpoint
CREATE TABLE "user_achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"app_id" integer NOT NULL,
	"api_name" varchar(255) NOT NULL,
	"unlocked" boolean DEFAULT false NOT NULL,
	"unlock_time" timestamp with time zone,
	CONSTRAINT "user_achievements_user_app_api_unique" UNIQUE("user_id","app_id","api_name")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"steam_id" varchar(32) NOT NULL,
	"persona_name" text DEFAULT '' NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_steam_id_unique" UNIQUE("steam_id")
);
--> statement-breakpoint
ALTER TABLE "tracked_games" ADD CONSTRAINT "tracked_games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;