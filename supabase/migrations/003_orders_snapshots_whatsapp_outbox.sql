-- ============================================================================
-- Migration 003: Order Item Fabric Snapshots, Photos & WhatsApp Outbox Fields
-- ============================================================================

ALTER TABLE IF EXISTS public.order_items
  ADD COLUMN IF NOT EXISTS fabric_id INTEGER REFERENCES public.fabrics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fabric_name_ar TEXT,
  ADD COLUMN IF NOT EXISTS pricing_method TEXT DEFAULT 'per_piece',
  ADD COLUMN IF NOT EXISTS attributes_json JSONB,
  ADD COLUMN IF NOT EXISTS dimensions_json JSONB,
  ADD COLUMN IF NOT EXISTS options_json JSONB;

ALTER TABLE IF EXISTS public.order_photos
  ALTER COLUMN storage_provider SET DEFAULT 'supabase';

ALTER TABLE IF EXISTS public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS recipient_role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;
