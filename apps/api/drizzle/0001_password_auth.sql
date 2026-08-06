-- Switch from Steam OpenID-only users to username/password + optional steam_id.
-- Adds: username, password_hash
-- Changes: steam_id becomes nullable (set during onboarding)
-- Keeps: persona_name, avatar_url (filled when steam_id is linked)

ALTER TABLE "users" ADD COLUMN "username" varchar(64);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_hash" text;--> statement-breakpoint
UPDATE "users"
SET
  "username" = 'legacy_' || "steam_id",
  "password_hash" = '!'
WHERE "username" IS NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "username" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE("username");--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "steam_id" DROP NOT NULL;
