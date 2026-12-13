ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" varchar(16) DEFAULT 'user' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "disabled_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "copy_overrides" (
	"id" serial PRIMARY KEY NOT NULL,
	"platform" varchar(16) NOT NULL,
	"locale" varchar(8) NOT NULL,
	"key" varchar(256) NOT NULL,
	"value" text NOT NULL,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "copy_overrides_platform_locale_key_unique" UNIQUE("platform","locale","key")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "copy_overrides" ADD CONSTRAINT "copy_overrides_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
