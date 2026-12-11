-- ============================================================================
-- GHAIMA LAUNDRY (غيمة لوندري) — COMPLETE CONSOLIDATED SUPABASE SCHEMA
-- Target: Brand-new OR partially-migrated PostgreSQL / Supabase database
-- Safe to paste once in Supabase SQL Editor and safe to re-run (Idempotent).
-- Includes: Extensions, Helper Functions, All 55 Tables, Constraints, Indexes,
-- Triggers, Supabase Storage Buckets, and Row Level Security (RLS) Policies.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 0. SHARED FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. USERS, PROFILES, RBAC, EMPLOYEES & CUSTOMERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supabase_user_id UUID,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE,
  email TEXT,
  password_hash TEXT,
  phone TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verification_method TEXT NOT NULL DEFAULT 'unverified',
  account_type TEXT NOT NULL DEFAULT 'CUSTOMER', -- CUSTOMER | EMPLOYEE | ADMIN
  role TEXT NOT NULL DEFAULT 'customer', -- customer | staff | admin | super_admin
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Non-destructive column upgrades if table existed from an earlier schema
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS supabase_user_id UUID,
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'firebase_uid'
  ) THEN
    ALTER TABLE public.profiles ALTER COLUMN firebase_uid DROP NOT NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_supabase_user_id_unique
  ON public.profiles (supabase_user_id)
  WHERE supabase_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unique_idx
  ON public.profiles (email);

CREATE TABLE IF NOT EXISTS public.roles (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description_ar TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS role_permissions_unique_idx
  ON public.role_permissions (role_id, permission_id);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id SERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_by_profile_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_idx
  ON public.user_roles (profile_id, role_id);

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL UNIQUE,
  job_title TEXT NOT NULL,
  department TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'دار السلام - بغداد',
  can_create_employees BOOLEAN NOT NULL DEFAULT FALSE,
  can_create_customers BOOLEAN NOT NULL DEFAULT TRUE,
  financial_access_scope TEXT NOT NULL DEFAULT 'none', -- none | collection | full
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  primary_phone TEXT NOT NULL,
  secondary_phone TEXT,
  notes TEXT,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. DAR AL-SALAM RESIDENTIAL COMPLEX
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.residential_complexes (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  location TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.building_categories (
  id SERIAL PRIMARY KEY,
  complex_id INTEGER NOT NULL REFERENCES public.residential_complexes(id) ON DELETE CASCADE,
  category_code TEXT NOT NULL UNIQUE, -- A | B | C | D | E
  name_ar TEXT NOT NULL,
  apartments_per_floor INTEGER NOT NULL,
  expected_buildings_count INTEGER NOT NULL,
  expected_apartments_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS public.buildings (
  id SERIAL PRIMARY KEY,
  complex_id INTEGER NOT NULL REFERENCES public.residential_complexes(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES public.building_categories(id) ON DELETE RESTRICT,
  building_code TEXT NOT NULL,
  total_floors INTEGER NOT NULL,
  apartments_per_floor INTEGER NOT NULL,
  total_apartments INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE UNIQUE INDEX IF NOT EXISTS buildings_complex_code_idx
  ON public.buildings (complex_id, building_code);

CREATE TABLE IF NOT EXISTS public.building_floors (
  id SERIAL PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
  floor_number INTEGER NOT NULL CHECK (floor_number >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS building_floors_unique_idx
  ON public.building_floors (building_id, floor_number);

CREATE TABLE IF NOT EXISTS public.apartments (
  id SERIAL PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
  floor_id INTEGER NOT NULL REFERENCES public.building_floors(id) ON DELETE CASCADE,
  floor_number INTEGER NOT NULL,
  unit_sequence INTEGER NOT NULL,
  apartment_number TEXT NOT NULL,
  occupancy_status TEXT NOT NULL DEFAULT 'unregistered' -- unregistered | occupied
);

CREATE UNIQUE INDEX IF NOT EXISTS apartments_building_number_idx
  ON public.apartments (building_id, apartment_number);

CREATE UNIQUE INDEX IF NOT EXISTS apartments_floor_seq_idx
  ON public.apartments (floor_id, unit_sequence);

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  apartment_id INTEGER NOT NULL REFERENCES public.apartments(id) ON DELETE RESTRICT,
  residency_type TEXT NOT NULL DEFAULT 'tenant', -- owner | tenant
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS customer_addresses_unique_idx
  ON public.customer_addresses (customer_id, apartment_id);

-- ============================================================================
-- 3. SERVICES, ITEMS, FABRICS, OPTIONS, AVAILABILITY & PRICING RULES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.services (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  image_url TEXT,
  pricing_method TEXT NOT NULL DEFAULT 'per_piece', -- per_piece | per_pair | per_kg | per_sqm | flat
  base_price_iqd INTEGER NOT NULL,
  estimated_hours INTEGER NOT NULL DEFAULT 24,
  terms_ar TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.service_items (
  id SERIAL PRIMARY KEY,
  service_id INTEGER NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT,
  description_en TEXT,
  unit_label_ar TEXT NOT NULL DEFAULT 'قطعة',
  image_url TEXT,
  pricing_method TEXT NOT NULL DEFAULT 'per_piece',
  requires_fabric BOOLEAN NOT NULL DEFAULT FALSE,
  requires_dimensions BOOLEAN NOT NULL DEFAULT FALSE,
  requires_weight BOOLEAN NOT NULL DEFAULT FALSE,
  price_iqd INTEGER NOT NULL,
  cost_iqd INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE public.service_items
  ADD COLUMN IF NOT EXISTS description_ar TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS pricing_method TEXT NOT NULL DEFAULT 'per_piece',
  ADD COLUMN IF NOT EXISTS requires_fabric BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS requires_dimensions BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS requires_weight BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.fabrics (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'natural', -- natural | synthetic | blended_special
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
  ON public.item_fabrics (service_item_id, fabric_id);

CREATE TABLE IF NOT EXISTS public.service_options (
  id SERIAL PRIMARY KEY,
  service_id INTEGER NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  service_item_id INTEGER REFERENCES public.service_items(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  option_type TEXT NOT NULL DEFAULT 'care', -- material | care | addon
  price_delta_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.service_availability (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL, -- service | item
  entity_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'available', -- available | unavailable | paused | restricted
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
  ON public.service_availability (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id SERIAL PRIMARY KEY,
  title_ar TEXT NOT NULL,
  rule_type TEXT NOT NULL, -- delivery_fee | discount_percent | discount_fixed | express_surcharge
  value INTEGER NOT NULL,
  min_order_iqd INTEGER NOT NULL DEFAULT 0,
  category_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. ORDERS, LIFECYCLE HISTORY, PHOTOS, MEDIA RETENTION & DELIVERY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  apartment_id INTEGER REFERENCES public.apartments(id) ON DELETE SET NULL,
  service_mode TEXT NOT NULL DEFAULT 'pickup_delivery', -- pickup_delivery | direct_dropoff
  urgency_tier TEXT NOT NULL DEFAULT 'standard_48h', -- standard_48h | express_24h
  status TEXT NOT NULL DEFAULT 'New',
  payment_status TEXT NOT NULL DEFAULT 'Unpaid',
  payment_method TEXT NOT NULL DEFAULT 'cash_on_delivery',
  subtotal_iqd INTEGER NOT NULL DEFAULT 0,
  discount_iqd INTEGER NOT NULL DEFAULT 0,
  delivery_fee_iqd INTEGER NOT NULL DEFAULT 0,
  urgency_fee_iqd INTEGER NOT NULL DEFAULT 0,
  total_iqd INTEGER NOT NULL DEFAULT 0,
  paid_iqd INTEGER NOT NULL DEFAULT 0,
  remaining_iqd INTEGER NOT NULL DEFAULT 0,
  pickup_scheduled_at TIMESTAMPTZ,
  delivery_scheduled_at TIMESTAMPTZ,
  expected_ready_at TIMESTAMPTZ,
  assigned_employee_id UUID REFERENCES public.employees(id),
  assigned_courier_id UUID REFERENCES public.employees(id),
  customer_lat TEXT,
  customer_lng TEXT,
  location_accuracy_m INTEGER,
  location_verified BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_courier_status TEXT NOT NULL DEFAULT 'awaiting_dispatch',
  pickup_confirmed_by_name TEXT,
  pickup_confirmed_at TIMESTAMPTZ,
  notes TEXT,
  qr_token TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'web_booking',
  delivered_at TIMESTAMPTZ,
  delivered_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  delivered_by_name TEXT,
  media_delete_scheduled_at TIMESTAMPTZ,
  media_deleted_at TIMESTAMPTZ,
  media_deletion_status TEXT NOT NULL DEFAULT 'none',
  client_idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivered_by_name TEXT,
  ADD COLUMN IF NOT EXISTS media_delete_scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_deletion_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS client_idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS orders_client_idempotency_idx
  ON public.orders (client_idempotency_key);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  service_item_id INTEGER REFERENCES public.service_items(id) ON DELETE SET NULL,
  fabric_id INTEGER REFERENCES public.fabrics(id) ON DELETE SET NULL,
  fabric_name_ar TEXT,
  pricing_method TEXT DEFAULT 'per_piece',
  attributes_json JSONB,
  dimensions_json JSONB,
  options_json JSONB,
  item_name_ar TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_iqd INTEGER NOT NULL,
  line_total_iqd INTEGER NOT NULL,
  notes TEXT
);

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS fabric_id INTEGER REFERENCES public.fabrics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fabric_name_ar TEXT,
  ADD COLUMN IF NOT EXISTS pricing_method TEXT DEFAULT 'per_piece',
  ADD COLUMN IF NOT EXISTS attributes_json JSONB,
  ADD COLUMN IF NOT EXISTS dimensions_json JSONB,
  ADD COLUMN IF NOT EXISTS options_json JSONB;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by_profile_id UUID REFERENCES public.profiles(id),
  changed_by_name TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id UUID REFERENCES public.order_items(id) ON DELETE SET NULL,
  stage TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'supabase',
  bucket_name TEXT,
  object_key TEXT,
  sha256_hash TEXT,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  damage_notes TEXT,
  is_customer_visible BOOLEAN NOT NULL DEFAULT TRUE,
  delete_scheduled_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  deletion_status TEXT NOT NULL DEFAULT 'active',
  deletion_error TEXT,
  uploaded_by_profile_id UUID REFERENCES public.profiles(id),
  uploaded_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.order_photos
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'supabase',
  ADD COLUMN IF NOT EXISTS bucket_name TEXT,
  ADD COLUMN IF NOT EXISTS object_key TEXT,
  ADD COLUMN IF NOT EXISTS sha256_hash TEXT,
  ADD COLUMN IF NOT EXISTS delete_scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deletion_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS deletion_error TEXT;

CREATE INDEX IF NOT EXISTS order_photos_order_idx ON public.order_photos (order_id);
CREATE INDEX IF NOT EXISTS order_photos_deletion_idx ON public.order_photos (deletion_status, delete_scheduled_at);
CREATE INDEX IF NOT EXISTS order_photos_object_key_idx ON public.order_photos (object_key);

CREATE TABLE IF NOT EXISTS public.media_deletion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  last_error TEXT,
  locked_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS media_deletion_jobs_due_idx
  ON public.media_deletion_jobs (status, scheduled_for);

CREATE TABLE IF NOT EXISTS public.media_deletion_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES public.media_deletion_jobs(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  order_photo_id UUID REFERENCES public.order_photos(id) ON DELETE SET NULL,
  object_key TEXT NOT NULL,
  storage_provider TEXT NOT NULL,
  freed_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_message TEXT,
  executed_by TEXT NOT NULL DEFAULT 'system_scheduler',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS media_deletion_logs_order_idx
  ON public.media_deletion_logs (order_id, created_at);

CREATE TABLE IF NOT EXISTS public.delivery_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL,
  courier_employee_id UUID REFERENCES public.employees(id),
  apartment_id INTEGER REFERENCES public.apartments(id),
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Pending',
  confirmed_at TIMESTAMPTZ,
  courier_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. FINANCE, INVOICES, PAYMENTS, RECEIPTS, INVENTORY & DOUBLE-ENTRY JOURNAL
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.accounts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  account_type TEXT NOT NULL,
  balance_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_type TEXT NOT NULL DEFAULT 'order_invoice',
  subtotal_iqd INTEGER NOT NULL,
  discount_iqd INTEGER NOT NULL DEFAULT 0,
  delivery_fee_iqd INTEGER NOT NULL DEFAULT 0,
  urgency_fee_iqd INTEGER NOT NULL DEFAULT 0,
  total_iqd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  issued_by_profile_id UUID REFERENCES public.profiles(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.invoices(id),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  amount_iqd INTEGER NOT NULL,
  account_id INTEGER REFERENCES public.accounts(id),
  external_tx_ref TEXT,
  collected_by_employee_id UUID REFERENCES public.employees(id),
  collected_by_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  receipt_kind TEXT NOT NULL DEFAULT 'collection_voucher',
  amount_iqd INTEGER NOT NULL,
  issued_by_name TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  category TEXT NOT NULL,
  supplied_materials TEXT,
  balance_due_iqd INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id SERIAL PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  unit_ar TEXT NOT NULL,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0,
  unit_cost_iqd INTEGER NOT NULL DEFAULT 0,
  reorder_level INTEGER NOT NULL DEFAULT 5,
  supplier_id INTEGER REFERENCES public.suppliers(id)
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_type TEXT NOT NULL,
  category_ar TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_iqd INTEGER NOT NULL,
  account_id INTEGER REFERENCES public.accounts(id),
  supplier_id INTEGER REFERENCES public.suppliers(id),
  recorded_by_profile_id UUID REFERENCES public.profiles(id),
  expense_date TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_number TEXT NOT NULL UNIQUE,
  entry_date TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,
  description TEXT NOT NULL,
  total_debit_iqd INTEGER NOT NULL,
  total_credit_iqd INTEGER NOT NULL,
  created_by_profile_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.journal_entry_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  account_code TEXT NOT NULL,
  account_name_ar TEXT NOT NULL,
  debit_iqd INTEGER NOT NULL DEFAULT 0,
  credit_iqd INTEGER NOT NULL DEFAULT 0,
  memo TEXT
);

-- ============================================================================
-- 6. PWA SETTINGS, WHATSAPP PLATFORM, LOYALTY, AUDIT LOGS & APP SETTINGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pwa_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  app_name TEXT NOT NULL DEFAULT 'Ghaima Laundry',
  short_name TEXT NOT NULL DEFAULT 'Ghaima',
  description_ar TEXT NOT NULL DEFAULT 'نظام غيمة لوندري الذكي للعناية بالملابس والمفروشات في مجمع دار السلام السكني ببغداد.',
  description_en TEXT NOT NULL DEFAULT 'Smart laundry care and photo-verified doorstep pickup for Dar Al-Salam Complex residents.',
  icon_url TEXT NOT NULL DEFAULT '/pwa-512x512.png',
  splash_image_url TEXT NOT NULL DEFAULT '/pwa-512x512.png',
  splash_bg_color TEXT NOT NULL DEFAULT '#F8FAFC',
  theme_color TEXT NOT NULL DEFAULT '#0057D9',
  background_color TEXT NOT NULL DEFAULT '#F8FAFC',
  install_banner_text_ar TEXT NOT NULL DEFAULT 'ثبّت تطبيق غيمة لوندري على هاتفك للوصول الفوري وتتبع الطلبات بدون متجر.',
  install_banner_text_en TEXT NOT NULL DEFAULT 'Install Ghayma Laundry on your phone for instant access and live order tracking.',
  show_install_button BOOLEAN NOT NULL DEFAULT TRUE,
  ios_instructions_ar TEXT NOT NULL DEFAULT 'اضغط على زر المشاركة (Share) في Safari ثم اختر إضافة إلى الشاشة الرئيسية.',
  ios_instructions_en TEXT NOT NULL DEFAULT 'Tap Share in Safari toolbar, then select Add to Home Screen.',
  enable_offline_page BOOLEAN NOT NULL DEFAULT TRUE,
  enable_push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  status TEXT NOT NULL DEFAULT 'disconnected',
  business_phone_local TEXT NOT NULL DEFAULT '07887771110',
  business_phone_intl TEXT NOT NULL DEFAULT '9647887771110',
  business_account_name TEXT NOT NULL DEFAULT 'غيمة لوندري — Ghayma Laundry',
  waba_id TEXT,
  phone_number_id TEXT,
  coexistence_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  coexistence_mode TEXT NOT NULL DEFAULT 'not_checked',
  coexistence_reason_ar TEXT,
  webhook_verified BOOLEAN NOT NULL DEFAULT FALSE,
  token_status TEXT NOT NULL DEFAULT 'missing',
  last_connected_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  connected_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Created BEFORE whatsapp_messages & whatsapp_outbox so FKs resolve cleanly
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  phone_number TEXT NOT NULL,
  customer_name TEXT,
  status TEXT NOT NULL DEFAULT 'new', -- new | open | closed
  unread_count INTEGER NOT NULL DEFAULT 0,
  last_customer_message_at TIMESTAMPTZ,
  last_message_preview TEXT,
  last_message_direction TEXT, -- inbound | outbound | system
  last_message_at TIMESTAMPTZ,
  assigned_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_conversations_phone_unique_idx
  ON public.whatsapp_conversations (phone_number);

CREATE INDEX IF NOT EXISTS whatsapp_conversations_status_idx
  ON public.whatsapp_conversations (status, last_message_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  direction TEXT NOT NULL DEFAULT 'outbound',
  recipient_role TEXT NOT NULL DEFAULT 'customer',
  sender_type TEXT NOT NULL DEFAULT 'system',
  staff_name TEXT,
  event_type TEXT,
  idempotency_key TEXT,
  phone_number TEXT NOT NULL,
  message_type TEXT NOT NULL,
  template_name TEXT,
  payload_preview TEXT NOT NULL,
  media_url TEXT,
  media_mime TEXT,
  window_type TEXT NOT NULL DEFAULT 'template',
  is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  error_code TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS direction TEXT NOT NULL DEFAULT 'outbound',
  ADD COLUMN IF NOT EXISTS recipient_role TEXT NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS sender_type TEXT NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS staff_name TEXT,
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS media_mime TEXT,
  ADD COLUMN IF NOT EXISTS window_type TEXT NOT NULL DEFAULT 'template',
  ADD COLUMN IF NOT EXISTS is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_idempotency_unique_idx
  ON public.whatsapp_messages (idempotency_key);

CREATE INDEX IF NOT EXISTS whatsapp_messages_order_idx
  ON public.whatsapp_messages (order_id, created_at);

CREATE INDEX IF NOT EXISTS whatsapp_messages_conv_created_idx
  ON public.whatsapp_messages (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  meta_template_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'UTILITY',
  language TEXT NOT NULL DEFAULT 'ar',
  title_ar TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  variables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  meta_status TEXT NOT NULL DEFAULT 'LOCAL_DRAFT',
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  recipient_phone TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS whatsapp_outbox_due_idx
  ON public.whatsapp_outbox (status, next_retry_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_customer_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL UNIQUE,
  utility_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'admin',
  updated_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  consented_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  auto_send_on_ready BOOLEAN NOT NULL DEFAULT TRUE,
  auto_send_events JSONB NOT NULL DEFAULT '{"order_ready":true,"order_created":false,"clothes_received":false,"order_delivered":false}'::jsonb,
  selected_template_key TEXT NOT NULL DEFAULT 'order_ready',
  custom_ready_message_ar TEXT,
  media_retention_hours INTEGER NOT NULL DEFAULT 48,
  auto_delete_media_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  points_delta INTEGER NOT NULL,
  tx_type TEXT NOT NULL,
  note TEXT,
  created_by_profile_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES public.profiles(id),
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT,
  metadata JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by_profile_id UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. VISITOR CONSENTS, NOTIFICATIONS, PUSH, REMINDERS & CATALOG MEDIA ASSETS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.visitor_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_key TEXT NOT NULL UNIQUE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  cookies_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  location_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  latitude TEXT,
  longitude TEXT,
  accuracy_meters INTEGER,
  last_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  visitor_key TEXT,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  event_key TEXT,
  notification_type TEXT NOT NULL DEFAULT 'ORDER_UPDATE',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'UNREAD',
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  delivery_status TEXT NOT NULL DEFAULT 'sent',
  scheduled_for TIMESTAMPTZ,
  dispatched_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  cancelled_at TIMESTAMPTZ,
  broadcast_group_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  action_url TEXT,
  metadata_json JSONB,
  created_by_profile_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.customer_notifications
  ADD COLUMN IF NOT EXISTS event_key TEXT,
  ADD COLUMN IF NOT EXISTS notification_type TEXT NOT NULL DEFAULT 'ORDER_UPDATE',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'UNREAD',
  ADD COLUMN IF NOT EXISTS delivery_status TEXT NOT NULL DEFAULT 'sent',
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS broadcast_group_id TEXT,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS action_url TEXT,
  ADD COLUMN IF NOT EXISTS metadata_json JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS customer_notifications_event_key_unique_idx
  ON public.customer_notifications (event_key);

CREATE INDEX IF NOT EXISTS customer_notifications_customer_idx
  ON public.customer_notifications (customer_id, is_read, created_at);

CREATE INDEX IF NOT EXISTS customer_notifications_sched_idx
  ON public.customer_notifications (delivery_status, scheduled_for);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  web_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  visitor_key TEXT,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_customer_idx
  ON public.push_subscriptions (customer_id, is_active);

CREATE TABLE IF NOT EXISTS public.customer_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  phone_number TEXT,
  email TEXT,
  reminder_type TEXT NOT NULL DEFAULT 'appointment_reminder',
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  channels_json JSONB NOT NULL DEFAULT '["in_site"]'::jsonb,
  scheduled_for TIMESTAMPTZ NOT NULL,
  recurrence_rule TEXT NOT NULL DEFAULT 'none',
  recurrence_until TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled',
  idempotency_key TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  skip_reason TEXT,
  last_dispatched_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customer_reminders_due_idx
  ON public.customer_reminders (status, scheduled_for);

CREATE INDEX IF NOT EXISTS customer_reminders_order_idx
  ON public.customer_reminders (order_id, status);

CREATE TABLE IF NOT EXISTS public.reminder_dispatch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id UUID NOT NULL REFERENCES public.customer_reminders(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_ref TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS reminder_dispatch_logs_rem_idx
  ON public.reminder_dispatch_logs (reminder_id, created_at);

CREATE TABLE IF NOT EXISTS public.catalog_media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id INTEGER NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  service_item_id INTEGER REFERENCES public.service_items(id) ON DELETE CASCADE,
  fabric_id INTEGER REFERENCES public.fabrics(id) ON DELETE SET NULL,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  alt_ar TEXT,
  alt_en TEXT,
  prompt_used TEXT,
  source_type TEXT NOT NULL DEFAULT 'upload',
  storage_provider TEXT NOT NULL DEFAULT 'local',
  bucket_name TEXT,
  object_key TEXT,
  public_url TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  width INTEGER,
  height INTEGER,
  size_bytes INTEGER,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS catalog_media_assets_lookup_idx
  ON public.catalog_media_assets (service_item_id, fabric_id, is_active);

-- ============================================================================
-- 8. UPDATED_AT TRIGGERS (Idempotent across all mutable tables)
-- ============================================================================

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'employees',
    'customers',
    'services',
    'service_availability',
    'orders',
    'media_deletion_jobs',
    'delivery_tasks',
    'pwa_settings',
    'whatsapp_connections',
    'whatsapp_conversations',
    'whatsapp_message_templates',
    'whatsapp_outbox',
    'whatsapp_customer_consents',
    'whatsapp_settings',
    'app_settings',
    'visitor_consents',
    'notification_preferences',
    'push_subscriptions',
    'customer_reminders',
    'catalog_media_assets'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;
END $$;

-- ============================================================================
-- 9. SUPABASE STORAGE BUCKETS
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'order-media',
      'order-media',
      FALSE,
      4718592,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'catalog-media',
      'catalog-media',
      TRUE,
      4718592,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- ============================================================================
-- 10. ROW LEVEL SECURITY (RLS) POLICIES FOR SUPABASE
-- ============================================================================

DO $$
BEGIN
  IF to_regprocedure('auth.uid()') IS NOT NULL THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.order_photos ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.customer_notifications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.service_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.fabrics ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.item_fabrics ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.service_options ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.service_availability ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.catalog_media_assets ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.pwa_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_message_templates ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.whatsapp_customer_consents ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
    CREATE POLICY profiles_select_own ON public.profiles
      FOR SELECT TO authenticated
      USING (supabase_user_id = auth.uid());

    DROP POLICY IF EXISTS catalog_services_public_read ON public.services;
    CREATE POLICY catalog_services_public_read ON public.services
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_service_items_public_read ON public.service_items;
    CREATE POLICY catalog_service_items_public_read ON public.service_items
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_fabrics_public_read ON public.fabrics;
    CREATE POLICY catalog_fabrics_public_read ON public.fabrics
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_item_fabrics_public_read ON public.item_fabrics;
    CREATE POLICY catalog_item_fabrics_public_read ON public.item_fabrics
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_service_options_public_read ON public.service_options;
    CREATE POLICY catalog_service_options_public_read ON public.service_options
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_availability_public_read ON public.service_availability;
    CREATE POLICY catalog_availability_public_read ON public.service_availability
      FOR SELECT TO anon, authenticated
      USING (is_visible = TRUE);

    DROP POLICY IF EXISTS catalog_pricing_rules_public_read ON public.pricing_rules;
    CREATE POLICY catalog_pricing_rules_public_read ON public.pricing_rules
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS catalog_media_assets_public_read ON public.catalog_media_assets;
    CREATE POLICY catalog_media_assets_public_read ON public.catalog_media_assets
      FOR SELECT TO anon, authenticated
      USING (is_active = TRUE);

    DROP POLICY IF EXISTS pwa_settings_public_read ON public.pwa_settings;
    CREATE POLICY pwa_settings_public_read ON public.pwa_settings
      FOR SELECT TO anon, authenticated
      USING (setting_key = 'default');

    DROP POLICY IF EXISTS orders_select_own ON public.orders;
    CREATE POLICY orders_select_own ON public.orders
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.customers c
          JOIN public.profiles p ON p.id = c.profile_id
          WHERE c.id = orders.customer_id
            AND p.supabase_user_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS order_photos_select_own ON public.order_photos;
    CREATE POLICY order_photos_select_own ON public.order_photos
      FOR SELECT TO authenticated
      USING (
        is_customer_visible = TRUE
        AND EXISTS (
          SELECT 1
          FROM public.orders o
          JOIN public.customers c ON c.id = o.customer_id
          JOIN public.profiles p ON p.id = c.profile_id
          WHERE o.id = order_photos.order_id
            AND p.supabase_user_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS notifications_select_own ON public.customer_notifications;
    CREATE POLICY notifications_select_own ON public.customer_notifications
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = customer_notifications.profile_id
            AND p.supabase_user_id = auth.uid()
        )
      );
  END IF;
END $$;
