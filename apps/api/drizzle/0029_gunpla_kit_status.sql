ALTER TABLE "gunpla_kits" ADD COLUMN IF NOT EXISTS "status" varchar(16) DEFAULT 'not_started' NOT NULL;
