CREATE TABLE "supply_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"quantity" numeric(12, 2) DEFAULT '0' NOT NULL,
	"unit" varchar(32) DEFAULT 'ชิ้น' NOT NULL,
	"low_threshold" numeric(12, 2) DEFAULT '1' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"last_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supply_items" ADD CONSTRAINT "supply_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "supply_items_user_name_idx" ON "supply_items" USING btree ("user_id","name");
--> statement-breakpoint
CREATE INDEX "supply_items_user_updated_idx" ON "supply_items" USING btree ("user_id","updated_at" DESC NULLS LAST);
