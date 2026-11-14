CREATE TABLE "gunpla_section_parts" (
	"section_id" integer NOT NULL,
	"part_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gunpla_section_parts" ADD CONSTRAINT "gunpla_section_parts_section_id_gunpla_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."gunpla_sections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_section_parts" ADD CONSTRAINT "gunpla_section_parts_part_id_gunpla_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."gunpla_parts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "gunpla_section_parts_unique" ON "gunpla_section_parts" USING btree ("section_id","part_id");
--> statement-breakpoint
CREATE INDEX "gunpla_section_parts_section_idx" ON "gunpla_section_parts" USING btree ("section_id");
--> statement-breakpoint
CREATE INDEX "gunpla_section_parts_part_idx" ON "gunpla_section_parts" USING btree ("part_id");
--> statement-breakpoint
INSERT INTO "gunpla_section_parts" ("section_id", "part_id")
SELECT "section_id", "id" FROM "gunpla_parts" WHERE "section_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE "gunpla_parts" DROP CONSTRAINT "gunpla_parts_section_id_gunpla_sections_id_fk";
--> statement-breakpoint
DROP INDEX IF EXISTS "gunpla_parts_section_idx";
--> statement-breakpoint
ALTER TABLE "gunpla_parts" DROP COLUMN "section_id";
