ALTER TABLE "gunpla_parts" DROP CONSTRAINT "gunpla_parts_section_id_gunpla_sections_id_fk";
--> statement-breakpoint
ALTER TABLE "gunpla_parts" ALTER COLUMN "section_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "gunpla_parts" ADD CONSTRAINT "gunpla_parts_section_id_gunpla_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."gunpla_sections"("id") ON DELETE set null ON UPDATE no action;
