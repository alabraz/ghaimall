CREATE TABLE "media_deletion_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"last_error" text,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_deletion_jobs_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "media_deletion_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid,
	"order_id" uuid,
	"order_photo_id" uuid,
	"object_key" text NOT NULL,
	"storage_provider" text NOT NULL,
	"freed_bytes" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"error_message" text,
	"executed_by" text DEFAULT 'system_scheduler' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"in_app_enabled" boolean DEFAULT true NOT NULL,
	"whatsapp_opt_in" boolean DEFAULT true NOT NULL,
	"web_push_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_customer_id_unique" UNIQUE("customer_id")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"setting_key" text DEFAULT 'default' NOT NULL,
	"auto_send_on_ready" boolean DEFAULT true NOT NULL,
	"auto_send_events" jsonb DEFAULT '{"order_ready":true,"order_created":false,"clothes_received":false,"order_delivered":false}'::jsonb NOT NULL,
	"selected_template_key" text DEFAULT 'order_ready' NOT NULL,
	"custom_ready_message_ar" text,
	"media_retention_hours" integer DEFAULT 48 NOT NULL,
	"auto_delete_media_enabled" boolean DEFAULT true NOT NULL,
	"updated_by_profile_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_settings_setting_key_unique" UNIQUE("setting_key")
);
--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD COLUMN "event_key" text;--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD COLUMN "delivery_status" text DEFAULT 'sent' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD COLUMN "read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD COLUMN "action_url" text;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "storage_provider" text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "bucket_name" text;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "object_key" text;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "sha256_hash" text;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "delete_scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "deletion_status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_photos" ADD COLUMN "deletion_error" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivered_by_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivered_by_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "media_delete_scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "media_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "media_deletion_status" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD COLUMN "direction" text DEFAULT 'outbound' NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD COLUMN "event_type" text;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "media_deletion_jobs" ADD CONSTRAINT "media_deletion_jobs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_deletion_logs" ADD CONSTRAINT "media_deletion_logs_job_id_media_deletion_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."media_deletion_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_deletion_logs" ADD CONSTRAINT "media_deletion_logs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_deletion_logs" ADD CONSTRAINT "media_deletion_logs_order_photo_id_order_photos_id_fk" FOREIGN KEY ("order_photo_id") REFERENCES "public"."order_photos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_updated_by_profile_id_profiles_id_fk" FOREIGN KEY ("updated_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_deletion_jobs_due_idx" ON "media_deletion_jobs" USING btree ("status","scheduled_for");--> statement-breakpoint
CREATE INDEX "media_deletion_logs_order_idx" ON "media_deletion_logs" USING btree ("order_id","created_at");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivered_by_profile_id_profiles_id_fk" FOREIGN KEY ("delivered_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_notifications_event_key_unique_idx" ON "customer_notifications" USING btree ("event_key");--> statement-breakpoint
CREATE INDEX "customer_notifications_customer_idx" ON "customer_notifications" USING btree ("customer_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX "order_photos_order_idx" ON "order_photos" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_photos_deletion_idx" ON "order_photos" USING btree ("deletion_status","delete_scheduled_at");--> statement-breakpoint
CREATE INDEX "order_photos_object_key_idx" ON "order_photos" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_messages_idempotency_unique_idx" ON "whatsapp_messages" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "whatsapp_messages_order_idx" ON "whatsapp_messages" USING btree ("order_id","created_at");