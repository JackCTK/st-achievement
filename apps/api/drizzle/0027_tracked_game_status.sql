ALTER TABLE "tracked_games" ADD COLUMN IF NOT EXISTS "status" varchar(16) DEFAULT 'playing' NOT NULL;
--> statement-breakpoint
UPDATE "tracked_games" SET "status" = 'playing' WHERE "status" IS NULL OR "status" = '';
