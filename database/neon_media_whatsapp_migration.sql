-- ============================================================================
-- GHAIMA LAUNDRY — Non-Destructive PostgreSQL Migration (Neon SQL Editor Ready)
-- Automated Media Retention (48h post-delivery), S3 Metadata, WhatsApp & Alerts
-- Safe to run on an existing live database without deleting any data.
-- ============================================================================

-- 1. Extend orders table with delivery timestamp & automated media retention tracking
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivered_at" TIMESTAMPTZ;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivered_by_profile_id" UUID REFERENCES "profiles"("id") ON DELETE SET NULL;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivered_by_name" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "media_delete_scheduled_at" TIMESTAMPTZ;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "media_deleted_at" TIMESTAMPTZ;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "media_deletion_status" TEXT NOT NULL DEFAULT 'none';

-- 2. Extend order_photos table with S3 object storage metadata & deletion lifecycle
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "storage_provider" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "bucket_name" TEXT;
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "object_key" TEXT;
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "sha256_hash" TEXT;
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "delete_scheduled_at" TIMESTAMPTZ;
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ;
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "deletion_status" TEXT NOT NULL DEFAULT 'active';
ALTER TABLE "order_photos" ADD COLUMN IF NOT EXISTS "deletion_error" TEXT;

CREATE INDEX IF NOT EXISTS "order_photos_order_idx" ON "order_photos" ("order_id");
CREATE INDEX IF NOT EXISTS "order_photos_deletion_idx" ON "order_photos" ("deletion_status", "delete_scheduled_at");
CREATE INDEX IF NOT EXISTS "order_photos_object_key_idx" ON "order_photos" ("object_key");

-- 3. Media deletion job queue & permanent deletion audit logs
CREATE TABLE IF NOT EXISTS "media_deletion_jobs" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "order_id" UUID NOT NULL UNIQUE REFERENCES "orders"("id") ON DELETE CASCADE,
  "scheduled_for" TIMESTAMPTZ NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "last_error" TEXT,
  "locked_at" TIMESTAMPTZ,
  "completed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "media_deletion_jobs_due_idx" ON "media_deletion_jobs" ("status", "scheduled_for");

CREATE TABLE IF NOT EXISTS "media_deletion_logs" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "job_id" UUID REFERENCES "media_deletion_jobs"("id") ON DELETE SET NULL,
  "order_id" UUID REFERENCES "orders"("id") ON DELETE SET NULL,
  "order_photo_id" UUID REFERENCES "order_photos"("id") ON DELETE SET NULL,
  "object_key" TEXT NOT NULL,
  "storage_provider" TEXT NOT NULL,
  "freed_bytes" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL,
  "error_message" TEXT,
  "executed_by" TEXT NOT NULL DEFAULT 'system_scheduler',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "media_deletion_logs_order_idx" ON "media_deletion_logs" ("order_id", "created_at");

-- 4. Extend whatsapp_messages with direction, event tracking, and idempotency key
ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT 'outbound';
ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "event_type" TEXT;
ALTER TABLE "whatsapp_messages" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_messages_idempotency_unique_idx" ON "whatsapp_messages" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "whatsapp_messages_order_idx" ON "whatsapp_messages" ("order_id", "created_at");

-- 5. WhatsApp & Media Retention Configuration Table (non-secret operational settings only)
CREATE TABLE IF NOT EXISTS "whatsapp_settings" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "setting_key" TEXT NOT NULL UNIQUE DEFAULT 'default',
  "auto_send_on_ready" BOOLEAN NOT NULL DEFAULT TRUE,
  "auto_send_events" JSONB NOT NULL DEFAULT '{"order_ready":true,"order_created":false,"clothes_received":false,"order_delivered":false}'::jsonb,
  "selected_template_key" TEXT NOT NULL DEFAULT 'order_ready',
  "custom_ready_message_ar" TEXT,
  "media_retention_hours" INTEGER NOT NULL DEFAULT 48,
  "auto_delete_media_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "updated_by_profile_id" UUID REFERENCES "profiles"("id") ON DELETE SET NULL,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO "whatsapp_settings" ("setting_key")
VALUES ('default')
ON CONFLICT ("setting_key") DO NOTHING;

-- 6. Extend customer_notifications with event idempotency, delivery status, read_at, action_url
ALTER TABLE "customer_notifications" ADD COLUMN IF NOT EXISTS "event_key" TEXT;
ALTER TABLE "customer_notifications" ADD COLUMN IF NOT EXISTS "delivery_status" TEXT NOT NULL DEFAULT 'sent';
ALTER TABLE "customer_notifications" ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMPTZ;
ALTER TABLE "customer_notifications" ADD COLUMN IF NOT EXISTS "action_url" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "customer_notifications_event_key_unique_idx" ON "customer_notifications" ("event_key");
CREATE INDEX IF NOT EXISTS "customer_notifications_customer_idx" ON "customer_notifications" ("customer_id", "is_read", "created_at");

-- 7. Customer notification channel preferences
CREATE TABLE IF NOT EXISTS "notification_preferences" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "customer_id" UUID NOT NULL UNIQUE REFERENCES "customers"("id") ON DELETE CASCADE,
  "in_app_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "whatsapp_opt_in" BOOLEAN NOT NULL DEFAULT TRUE,
  "web_push_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. New RBAC permissions (idempotent)
INSERT INTO "permissions" ("code", "module", "description_ar") VALUES
  ('media.read', 'media', 'عرض ملفات الوسائط وجدولة الحذف'),
  ('media.manage', 'media', 'إعادة جدولة ومعالجة حذف الوسائط'),
  ('media.retention_config', 'media', 'تعديل مدة الاحتفاظ بالصور (للمدير العام فقط)'),
  ('whatsapp.manage', 'whatsapp', 'إدارة قوالب وإعدادات رسائل واتساب'),
  ('notifications.read', 'notifications', 'عرض وإدارة سجل إشعارات العملاء'),
  ('notifications.read_own', 'notifications', 'عرض إشعارات العميل الخاصة')
ON CONFLICT ("code") DO NOTHING;

-- 9. Extend service_items with full editable descriptions and sort order
ALTER TABLE "service_items" ADD COLUMN IF NOT EXISTS "description_ar" TEXT;
ALTER TABLE "service_items" ADD COLUMN IF NOT EXISTS "description_en" TEXT;
ALTER TABLE "service_items" ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;
