-- 006: In-Site & Push Notifications, Independent Customer Reminders, Visual Asset Library, and Booking Idempotency

ALTER TABLE IF EXISTS public.customer_notifications
  ADD COLUMN IF NOT EXISTS notification_type text NOT NULL DEFAULT 'ORDER_UPDATE',
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'UNREAD',
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS dispatched_at timestamptz,
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS broadcast_group_id text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS metadata_json jsonb;

CREATE INDEX IF NOT EXISTS customer_notifications_sched_idx
  ON public.customer_notifications (delivery_status, scheduled_for);

ALTER TABLE IF EXISTS public.notification_preferences
  ADD COLUMN IF NOT EXISTS email_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_opt_in boolean NOT NULL DEFAULT true;

ALTER TABLE IF EXISTS public.orders
  ADD COLUMN IF NOT EXISTS client_idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_client_idempotency_idx
  ON public.orders (client_idempotency_key);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  visitor_key text,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_customer_idx
  ON public.push_subscriptions (customer_id, is_active);

CREATE TABLE IF NOT EXISTS public.customer_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  phone_number text,
  email text,
  reminder_type text NOT NULL DEFAULT 'appointment_reminder',
  title_ar text NOT NULL,
  title_en text NOT NULL,
  body_ar text NOT NULL,
  body_en text NOT NULL,
  channels_json jsonb NOT NULL DEFAULT '["in_site"]'::jsonb,
  scheduled_for timestamptz NOT NULL,
  recurrence_rule text NOT NULL DEFAULT 'none',
  recurrence_until timestamptz,
  status text NOT NULL DEFAULT 'scheduled',
  idempotency_key text NOT NULL UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  skip_reason text,
  last_dispatched_at timestamptz,
  next_run_at timestamptz,
  cancelled_at timestamptz,
  created_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_reminders_due_idx
  ON public.customer_reminders (status, scheduled_for);

CREATE INDEX IF NOT EXISTS customer_reminders_order_idx
  ON public.customer_reminders (order_id, status);

CREATE TABLE IF NOT EXISTS public.reminder_dispatch_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id uuid NOT NULL REFERENCES public.customer_reminders(id) ON DELETE CASCADE,
  channel text NOT NULL,
  status text NOT NULL,
  provider_ref text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reminder_dispatch_logs_rem_idx
  ON public.reminder_dispatch_logs (reminder_id, created_at);

CREATE TABLE IF NOT EXISTS public.catalog_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id integer NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  service_item_id integer REFERENCES public.service_items(id) ON DELETE CASCADE,
  fabric_id integer REFERENCES public.fabrics(id) ON DELETE SET NULL,
  title_ar text NOT NULL,
  title_en text NOT NULL,
  alt_ar text,
  alt_en text,
  prompt_used text,
  source_type text NOT NULL DEFAULT 'upload',
  storage_provider text NOT NULL DEFAULT 'local',
  bucket_name text,
  object_key text,
  public_url text NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  width integer,
  height integer,
  size_bytes integer,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS catalog_media_assets_lookup_idx
  ON public.catalog_media_assets (service_item_id, fabric_id, is_active);

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_customer_reminders_updated_at ON public.customer_reminders;
CREATE TRIGGER trg_customer_reminders_updated_at
  BEFORE UPDATE ON public.customer_reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_catalog_media_assets_updated_at ON public.catalog_media_assets;
CREATE TRIGGER trg_catalog_media_assets_updated_at
  BEFORE UPDATE ON public.catalog_media_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
