-- One part row per physical plate: a runner with plate_count = 2 gets A-5 on
-- plate 1 and A-5 on plate 2, so cutting one does not mark the other.
ALTER TABLE "gunpla_parts" ADD COLUMN "plate_index" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "gunpla_parts_kit_runner_number_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX "gunpla_parts_kit_runner_number_plate_unique" ON "gunpla_parts" USING btree ("kit_id","runner_id","part_number","plate_index");
--> statement-breakpoint
-- Copy every existing part to plates 2…N. The old single row marked one cut, so
-- the new copies start uncut, except on kits already marked built.
INSERT INTO "gunpla_parts" ("kit_id", "runner_id", "part_number", "plate_index", "is_cut", "cut_at", "created_at")
SELECT
  p."kit_id",
  p."runner_id",
  p."part_number",
  plate.n,
  CASE WHEN k."status" = 'built' THEN p."is_cut" ELSE false END,
  CASE WHEN k."status" = 'built' THEN p."cut_at" ELSE NULL END,
  p."created_at"
FROM "gunpla_parts" p
JOIN "gunpla_runners" r ON r."id" = p."runner_id"
JOIN "gunpla_kits" k ON k."id" = p."kit_id"
CROSS JOIN LATERAL generate_series(2, r."plate_count") AS plate(n)
WHERE r."plate_count" > 1 AND p."plate_index" = 1
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- A part shared by several sections (e.g. Left arm + Right arm) now spreads
-- over the plates: the first section in sort order keeps plate 1, the second
-- moves to plate 2, and so on. Sections past the plate count stay on plate 1.
WITH ranked AS (
  SELECT
    sp."section_id",
    sp."part_id",
    p."kit_id",
    p."runner_id",
    p."part_number",
    r."plate_count",
    row_number() OVER (PARTITION BY sp."part_id" ORDER BY s."sort_order", s."id") AS rn
  FROM "gunpla_section_parts" sp
  JOIN "gunpla_parts" p ON p."id" = sp."part_id"
  JOIN "gunpla_runners" r ON r."id" = p."runner_id"
  JOIN "gunpla_sections" s ON s."id" = sp."section_id"
  WHERE r."plate_count" > 1 AND p."plate_index" = 1
)
UPDATE "gunpla_section_parts" sp
SET "part_id" = target."id"
FROM ranked
JOIN "gunpla_parts" target
  ON target."kit_id" = ranked."kit_id"
  AND target."runner_id" = ranked."runner_id"
  AND target."part_number" = ranked."part_number"
  AND target."plate_index" = ranked.rn
WHERE sp."section_id" = ranked."section_id"
  AND sp."part_id" = ranked."part_id"
  AND ranked.rn > 1
  AND ranked.rn <= ranked."plate_count";
