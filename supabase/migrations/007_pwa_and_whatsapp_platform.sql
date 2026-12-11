-- ============================================================================
-- Migration 007: PWA Settings, Official Meta WhatsApp Connections,
-- Conversations Inbox, Message Templates, Outbox Retry Queue, and Consents
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pwa_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL UNIQUE DEFAULT 'default',
  app_name text NOT NULL DEFAULT 'Ghaima Laundry',
  short_name text NOT NULL DEFAULT 'Ghaima',
  description_ar text NOT NULL DEFAULT 'نظام غيمة لوندري الذكي للعناية بالملابس والمفروشات في مجمع دار السلام السكني ببغداد.',
  description_en text NOT NULL DEFAULT 'Smart laundry care and photo-verified doorstep pickup for Dar Al-Salam Complex residents.',
  icon_url text NOT NULL DEFAULT '/pwa-512x512.png',
  splash_image_url text NOT NULL DEFAULT '/pwa-512x512.png',
  splash_bg_color text NOT NULL DEFAULT '#F8FAFC',
  theme_color text NOT NULL DEFAULT '#0057D9',
  background_color text NOT NULL DEFAULT '#F8FAFC',
  install_banner_text_ar text NOT NULL DEFAULT 'ثبّت تطبيق غيمة لوندري على هاتفك للوصول الفوري وتتبع الطلبات بدون متجر.',
  install_banner_text_en text NOT NULL DEFAULT 'Install Ghayma Laundry on your phone for instant access and live order tracking.',
  show_install_button boolean NOT NULL DEFAULT true,
  ios_instructions_ar text NOT NULL DEFAULT 'اضغط على زر المشاركة (Share) في Safari ثم اختر إضافة إلى الشاشة الرئيسية.',
  ios_instructions_en text NOT NULL DEFAULT 'Tap Share in Safari toolbar, then select Add to Home Screen.',
  enable_offline_page boolean NOT NULL DEFAULT true,
  enable_push_notifications boolean NOT NULL DEFAULT true,
  updated_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_key text NOT NULL UNIQUE DEFAULT 'default',
  status text NOT NULL DEFAULT 'disconnected', -- disconnected | pending_meta_config | ready_to_connect | connected | coexistence_active | error
  business_phone_local text NOT NULL DEFAULT '07887771110',
  business_phone_intl text NOT NULL DEFAULT '9647887771110',
  business_account_name text NOT NULL DEFAULT 'غيمة لوندري — Ghayma Laundry',
  waba_id text,
  phone_number_id text,
  coexistence_eligible boolean NOT NULL DEFAULT false,
  coexistence_mode text NOT NULL DEFAULT 'not_checked', -- not_checked | not_configured | coexistence_ready | coexistence_blocked | cloud_api_standard
  coexistence_reason_ar text,
  webhook_verified boolean NOT NULL DEFAULT false,
  token_status text NOT NULL DEFAULT 'missing', -- missing | env_configured | embedded_exchanged | expired
  last_connected_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  connected_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  phone_number text NOT NULL,
  customer_name text,
  status text NOT NULL DEFAULT 'new', -- new | open | closed
  unread_count integer NOT NULL DEFAULT 0,
  last_customer_message_at timestamptz,
  last_message_preview text,
  last_message_direction text, -- inbound | outbound | system
  last_message_at timestamptz,
  assigned_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_conversations_phone_unique_idx
  ON public.whatsapp_conversations (phone_number);

CREATE INDEX IF NOT EXISTS whatsapp_conversations_status_idx
  ON public.whatsapp_conversations (status, last_message_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  meta_template_name text NOT NULL,
  category text NOT NULL DEFAULT 'UTILITY', -- UTILITY | MARKETING | AUTHENTICATION
  language text NOT NULL DEFAULT 'ar',
  title_ar text NOT NULL,
  body_ar text NOT NULL,
  variables_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  meta_status text NOT NULL DEFAULT 'LOCAL_DRAFT', -- LOCAL_DRAFT | PENDING | APPROVED | REJECTED
  is_default boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  updated_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  recipient_phone text NOT NULL,
  event_type text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued', -- queued | processing | sent | retry_scheduled | failed | dead_letter | not_configured
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_retry_at timestamptz,
  last_error text,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_outbox_due_idx
  ON public.whatsapp_outbox (status, next_retry_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_customer_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  phone_number text NOT NULL UNIQUE,
  utility_opt_in boolean NOT NULL DEFAULT true,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'admin',
  updated_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  consented_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sender_type text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS staff_name text,
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_mime text,
  ADD COLUMN IF NOT EXISTS window_type text NOT NULL DEFAULT 'template',
  ADD COLUMN IF NOT EXISTS is_internal_note boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS whatsapp_messages_conv_created_idx
  ON public.whatsapp_messages (conversation_id, created_at);

-- Row Level Security for new tables
DO $$
BEGIN
  IF to_regprocedure('auth.uid()') IS NOT NULL THEN
    ALTER TABLE public.pwa_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_message_templates ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_customer_consents ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS pwa_settings_public_read ON public.pwa_settings;
    CREATE POLICY pwa_settings_public_read ON public.pwa_settings
      FOR SELECT TO anon, authenticated
      USING (setting_key = 'default');
  END IF;
END $$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'pwa_settings',
    'whatsapp_connections',
    'whatsapp_conversations',
    'whatsapp_message_templates',
    'whatsapp_outbox',
    'whatsapp_customer_consents'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;
END $$;

