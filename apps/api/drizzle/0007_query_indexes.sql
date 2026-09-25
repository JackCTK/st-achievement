CREATE INDEX IF NOT EXISTS "tracked_games_user_recent_idx" ON "tracked_games" ("user_id", "last_played_at" DESC NULLS LAST, "name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "achievements_app_display_idx" ON "achievements" ("app_id", "display_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "achievements_app_global_percent_idx" ON "achievements" ("app_id", "global_percent");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_achievements_user_app_unlocked_idx" ON "user_achievements" ("user_id", "app_id", "unlocked");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ebook_folders_user_sort_idx" ON "ebook_folders" ("user_id", "sort_order", "name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ebooks_user_folder_idx" ON "ebooks" ("user_id", "folder_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ebooks_folder_id_idx" ON "ebooks" ("folder_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ebooks_user_recent_idx" ON "ebooks" ("user_id", "last_read_at" DESC NULLS LAST, "created_at" DESC);
