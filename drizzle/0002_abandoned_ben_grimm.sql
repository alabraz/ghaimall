ALTER TABLE "service_items" ADD COLUMN "description_ar" text;--> statement-breakpoint
ALTER TABLE "service_items" ADD COLUMN "description_en" text;--> statement-breakpoint
ALTER TABLE "service_items" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;