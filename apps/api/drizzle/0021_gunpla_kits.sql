CREATE TABLE "gunpla_kits" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gunpla_runners" (
	"id" serial PRIMARY KEY NOT NULL,
	"kit_id" integer NOT NULL,
	"code" varchar(32) NOT NULL,
	"colors" text DEFAULT '' NOT NULL,
	"piece_count_estimate" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gunpla_sections" (
	"id" serial PRIMARY KEY NOT NULL,
	"kit_id" integer NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gunpla_parts" (
	"id" serial PRIMARY KEY NOT NULL,
	"kit_id" integer NOT NULL,
	"runner_id" integer NOT NULL,
	"section_id" integer NOT NULL,
	"part_number" varchar(32) NOT NULL,
	"is_cut" boolean DEFAULT false NOT NULL,
	"cut_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gunpla_kits" ADD CONSTRAINT "gunpla_kits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_runners" ADD CONSTRAINT "gunpla_runners_kit_id_gunpla_kits_id_fk" FOREIGN KEY ("kit_id") REFERENCES "public"."gunpla_kits"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_sections" ADD CONSTRAINT "gunpla_sections_kit_id_gunpla_kits_id_fk" FOREIGN KEY ("kit_id") REFERENCES "public"."gunpla_kits"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_parts" ADD CONSTRAINT "gunpla_parts_kit_id_gunpla_kits_id_fk" FOREIGN KEY ("kit_id") REFERENCES "public"."gunpla_kits"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_parts" ADD CONSTRAINT "gunpla_parts_runner_id_gunpla_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."gunpla_runners"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "gunpla_parts" ADD CONSTRAINT "gunpla_parts_section_id_gunpla_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."gunpla_sections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "gunpla_kits_user_updated_idx" ON "gunpla_kits" USING btree ("user_id","updated_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE UNIQUE INDEX "gunpla_runners_kit_code_unique" ON "gunpla_runners" USING btree ("kit_id","code");
--> statement-breakpoint
CREATE INDEX "gunpla_runners_kit_idx" ON "gunpla_runners" USING btree ("kit_id");
--> statement-breakpoint
CREATE INDEX "gunpla_sections_kit_idx" ON "gunpla_sections" USING btree ("kit_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "gunpla_parts_kit_runner_number_unique" ON "gunpla_parts" USING btree ("kit_id","runner_id","part_number");
--> statement-breakpoint
CREATE INDEX "gunpla_parts_kit_idx" ON "gunpla_parts" USING btree ("kit_id");
--> statement-breakpoint
CREATE INDEX "gunpla_parts_section_idx" ON "gunpla_parts" USING btree ("section_id");
--> statement-breakpoint
CREATE INDEX "gunpla_parts_runner_idx" ON "gunpla_parts" USING btree ("runner_id");
