-- ============================================================================
-- Migration 002: Central Fabrics, Service Options & Availability Controls
-- ============================================================================

ALTER TABLE IF EXISTS public.service_items
  ADD COLUMN IF NOT EXISTS pricing_method TEXT NOT NULL DEFAULT 'per_piece',
  ADD COLUMN IF NOT EXISTS requires_fabric BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS requires_dimensions BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS requires_weight BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.fabrics (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'natural',
  care_notes_ar TEXT,
  care_notes_en TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.item_fabrics (
  id SERIAL PRIMARY KEY,
  service_item_id INTEGER NOT NULL REFERENCES public.service_items(id) ON DELETE CASCADE,
  fabric_id INTEGER NOT NULL REFERENCES public.fabrics(id) ON DELETE CASCADE,
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  price_delta_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE UNIQUE INDEX IF NOT EXISTS item_fabrics_unique_idx
  ON public.item_fabrics(service_item_id, fabric_id);

CREATE TABLE IF NOT EXISTS public.service_options (
  id SERIAL PRIMARY KEY,
  service_id INTEGER NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  service_item_id INTEGER REFERENCES public.service_items(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  option_type TEXT NOT NULL DEFAULT 'care',
  price_delta_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.service_availability (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'available',
  accept_orders BOOLEAN NOT NULL DEFAULT TRUE,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  pause_reason_ar TEXT,
  customer_message_ar TEXT,
  paused_from TIMESTAMPTZ,
  resume_at TIMESTAMPTZ,
  max_qty_per_order INTEGER,
  updated_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS service_availability_entity_idx
  ON public.service_availability(entity_type, entity_id);

DROP TRIGGER IF EXISTS trg_service_availability_updated_at ON public.service_availability;
CREATE TRIGGER trg_service_availability_updated_at
  BEFORE UPDATE ON public.service_availability
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

