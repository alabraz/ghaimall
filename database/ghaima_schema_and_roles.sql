-- ============================================================================
-- GHAIMA LAUNDRY (غيمة لوندري) - DAR AL-SALAM COMPLEX, BAGHDAD, IRAQ
-- PostgreSQL Complete Schema + RBAC Roles & Permissions Seed Script
-- Engineered by ABRAZ+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES, ROLES, PERMISSIONS & RBAC
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  phone TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verification_method TEXT NOT NULL DEFAULT 'unverified',
  account_type TEXT NOT NULL DEFAULT 'CUSTOMER', -- CUSTOMER | EMPLOYEE | ADMIN
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS permissions (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description_ar TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  id SERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by_profile_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, role_id)
);

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL UNIQUE,
  job_title TEXT NOT NULL,
  department TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'دار السلام - بغداد',
  can_create_employees BOOLEAN NOT NULL DEFAULT FALSE,
  can_create_customers BOOLEAN NOT NULL DEFAULT TRUE,
  financial_access_scope TEXT NOT NULL DEFAULT 'none',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID UNIQUE REFERENCES profiles(id) ON DELETE SET NULL,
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

-- ----------------------------------------------------------------------------
-- 2. DAR AL-SALAM RESIDENTIAL COMPLEX
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS residential_complexes (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  location TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS building_categories (
  id SERIAL PRIMARY KEY,
  complex_id INTEGER NOT NULL REFERENCES residential_complexes(id) ON DELETE CASCADE,
  category_code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  apartments_per_floor INTEGER NOT NULL,
  expected_buildings_count INTEGER NOT NULL,
  expected_apartments_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS buildings (
  id SERIAL PRIMARY KEY,
  complex_id INTEGER NOT NULL REFERENCES residential_complexes(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES building_categories(id) ON DELETE RESTRICT,
  building_code TEXT NOT NULL,
  total_floors INTEGER NOT NULL,
  apartments_per_floor INTEGER NOT NULL,
  total_apartments INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (complex_id, building_code)
);

CREATE TABLE IF NOT EXISTS building_floors (
  id SERIAL PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  floor_number INTEGER NOT NULL CHECK (floor_number >= 1),
  UNIQUE (building_id, floor_number)
);

CREATE TABLE IF NOT EXISTS apartments (
  id SERIAL PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  floor_id INTEGER NOT NULL REFERENCES building_floors(id) ON DELETE CASCADE,
  floor_number INTEGER NOT NULL,
  unit_sequence INTEGER NOT NULL,
  apartment_number TEXT NOT NULL,
  occupancy_status TEXT NOT NULL DEFAULT 'unregistered',
  UNIQUE (building_id, apartment_number),
  UNIQUE (floor_id, unit_sequence)
);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE RESTRICT,
  residency_type TEXT NOT NULL DEFAULT 'tenant',
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, apartment_id)
);

-- ----------------------------------------------------------------------------
-- 3. SERVICES, ITEMS, PRICING RULES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  image_url TEXT,
  pricing_method TEXT NOT NULL DEFAULT 'per_piece',
  base_price_iqd INTEGER NOT NULL,
  estimated_hours INTEGER NOT NULL DEFAULT 48,
  terms_ar TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_items (
  id SERIAL PRIMARY KEY,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  unit_label_ar TEXT NOT NULL DEFAULT 'قطعة',
  image_url TEXT,
  price_iqd INTEGER NOT NULL,
  cost_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id SERIAL PRIMARY KEY,
  title_ar TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  value INTEGER NOT NULL,
  min_order_iqd INTEGER NOT NULL DEFAULT 0,
  category_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. ORDERS, TURNAROUND (48h / 24h EXPRESS), PHOTOS & DELIVERY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  apartment_id INTEGER REFERENCES apartments(id) ON DELETE SET NULL,
  service_mode TEXT NOT NULL DEFAULT 'pickup_delivery',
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
  assigned_employee_id UUID REFERENCES employees(id),
  assigned_courier_id UUID REFERENCES employees(id),
  notes TEXT,
  qr_token TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'web_booking',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  service_item_id INTEGER REFERENCES service_items(id) ON DELETE SET NULL,
  item_name_ar TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_iqd INTEGER NOT NULL,
  line_total_iqd INTEGER NOT NULL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by_profile_id UUID REFERENCES profiles(id),
  changed_by_name TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL,
  stage TEXT NOT NULL, -- Customer Booking | Before Pickup | Direct Reception | During Processing | Quality Inspection | Before Delivery | Customer Complaint
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  damage_notes TEXT,
  is_customer_visible BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by_profile_id UUID REFERENCES profiles(id),
  uploaded_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL,
  courier_employee_id UUID REFERENCES employees(id),
  apartment_id INTEGER REFERENCES apartments(id),
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Pending',
  confirmed_at TIMESTAMPTZ,
  courier_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. ACCOUNTING, INVOICES, PAYMENTS, LOYALTY, WHATSAPP & AUDIT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accounts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  account_type TEXT NOT NULL,
  balance_iqd INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_type TEXT NOT NULL DEFAULT 'order_invoice',
  subtotal_iqd INTEGER NOT NULL,
  discount_iqd INTEGER NOT NULL DEFAULT 0,
  delivery_fee_iqd INTEGER NOT NULL DEFAULT 0,
  urgency_fee_iqd INTEGER NOT NULL DEFAULT 0,
  total_iqd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  issued_by_profile_id UUID REFERENCES profiles(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES invoices(id),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  amount_iqd INTEGER NOT NULL,
  account_id INTEGER REFERENCES accounts(id),
  external_tx_ref TEXT,
  collected_by_employee_id UUID REFERENCES employees(id),
  collected_by_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  payment_id UUID NOT NULL UNIQUE REFERENCES payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  receipt_kind TEXT NOT NULL DEFAULT 'collection_voucher',
  amount_iqd INTEGER NOT NULL,
  issued_by_name TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  points_delta INTEGER NOT NULL,
  tx_type TEXT NOT NULL, -- earn | redeem | adjust
  note TEXT,
  created_by_profile_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  phone_number TEXT NOT NULL,
  message_type TEXT NOT NULL,
  template_name TEXT,
  payload_preview TEXT NOT NULL,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'not_configured',
  error_code TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id UUID REFERENCES profiles(id),
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT,
  metadata JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by_profile_id UUID REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. SEED ALL 9 RBAC ROLES & PERMISSIONS
-- ----------------------------------------------------------------------------
INSERT INTO roles (code, name_ar, name_en, description, is_system) VALUES
  ('SUPER_ADMIN', 'المدير العام للنظام', 'Super Admin', 'تحكم كامل بالنظام والحسابات والإعدادات وسجلات التدقيق', TRUE),
  ('ADMIN', 'مدير النظام', 'Admin', 'إدارة الوحدات التشغيلية والموظفين والعملاء ضمن الصلاحيات الممنوحة', TRUE),
  ('MANAGER', 'مدير العمليات', 'Operations Manager', 'متابعة التشغيل والموظفين والطلبات والتقارير', TRUE),
  ('RECEPTION', 'موظف استقبال', 'Reception', 'الاستقبال المباشر وإنشاء الطلبات وتوثيق الصور وتحصيل الصندوق', TRUE),
  ('SALES', 'مبيعات وخدمة عملاء', 'Sales & CRM', 'إدارة العملاء والحجوزات وعروض الأسعار ومتابعة CRM', TRUE),
  ('LAUNDRY_OPS', 'مشغل مغسلة وجودة', 'Laundry Operations', 'مراحل الفرز والغسيل والكوي وفحص الجودة والتصوير المرحلي', TRUE),
  ('DELIVERY', 'مندوب توصيل', 'Courier', 'مهام الاستلام والتسليم المسندة إليه فقط وتصوير ما قبل الاستلام والتسليم', TRUE),
  ('ACCOUNTANT', 'محاسب', 'Accountant', 'الفواتير والإيصالات والمصروفات والمشتريات والتقارير المالية', TRUE),
  ('CUSTOMER', 'عميل', 'Customer', 'حساب عميل في مجمع دار السلام لمتابعة الطلبات والفواتير والولاء', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, module, description_ar) VALUES
  ('*', 'system', 'كامل صلاحيات النظام'),
  ('users.read', 'users', 'عرض المستخدمين'),
  ('users.create_employee', 'users', 'إنشاء حسابات الموظفين'),
  ('users.create_customer', 'users', 'إنشاء حسابات العملاء'),
  ('users.manage_staff', 'users', 'إدارة أدوار وصلاحيات الموظفين'),
  ('buildings.read', 'buildings', 'استعراض أبنية وشقق دار السلام'),
  ('customers.read', 'customers', 'عرض ملفات العملاء'),
  ('customers.write', 'customers', 'إضافة وتعديل العملاء ونقاط الولاء'),
  ('services.read', 'services', 'عرض قائمة الخدمات والأسعار'),
  ('services.write', 'services', 'تعديل الأسعار وإرفاق صور الخدمات'),
  ('orders.read', 'orders', 'عرض جميع الطلبات'),
  ('orders.read_assigned', 'orders', 'عرض الطلبات المسندة للمندوب فقط'),
  ('orders.read_own', 'orders', 'عرض طلبات العميل الخاصة'),
  ('orders.write', 'orders', 'إنشاء وتعديل الطلبات'),
  ('orders.transition', 'orders', 'تغيير مراحل الطلبات بالكامل'),
  ('orders.transition_ops', 'orders', 'تحديث مراحل التشغيل والجودة'),
  ('photos.read', 'photos', 'عرض صور الملابس'),
  ('photos.read_assigned', 'photos', 'عرض صور الطلبات المسندة'),
  ('photos.read_own', 'photos', 'عرض صور طلبات العميل'),
  ('photos.write', 'photos', 'رفع صور توثيق الملابس'),
  ('photos.write_assigned', 'photos', 'رفع صور للطلبات المسندة للمندوب'),
  ('delivery.read', 'delivery', 'عرض مهام التوصيل'),
  ('delivery.assign', 'delivery', 'إسناد المهام للمندوبين'),
  ('delivery.read_own', 'delivery', 'عرض مهام التوصيل المسندة للمندوب'),
  ('delivery.update_own', 'delivery', 'تحديث حالة مهام التوصيل المسندة'),
  ('finance.read', 'finance', 'عرض التقارير والحسابات المالية'),
  ('finance.read_own', 'finance', 'عرض فواتير وإيصالات العميل'),
  ('finance.collect', 'finance', 'تحصيل المدفوعات وإصدار الإيصالات'),
  ('finance.collect_cod', 'finance', 'تحصيل الدفع عند الاستلام'),
  ('finance.invoice', 'finance', 'إصدار الفواتير'),
  ('finance.expense', 'finance', 'تسجيل المصروفات والموردين'),
  ('whatsapp.read', 'whatsapp', 'عرض سجل رسائل واتساب'),
  ('whatsapp.send', 'whatsapp', 'إرسال إشعارات واتساب'),
  ('reports.read', 'reports', 'عرض التقارير والإحصائيات'),
  ('audit.read', 'audit', 'عرض سجل التدقيق الأمني'),
  ('profile.read_own', 'profile', 'عرض الملف الشخصي للعميل'),
  ('loyalty.read_own', 'loyalty', 'عرض واستبدال نقاط الولاء الخاصة')
ON CONFLICT (code) DO NOTHING;

-- Bind SUPER_ADMIN -> *
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code = 'SUPER_ADMIN' AND p.code = '*'
ON CONFLICT DO NOTHING;

-- Bind ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'users.read','users.create_employee','users.create_customer','users.manage_staff',
  'buildings.read','customers.read','customers.write','services.read','services.write',
  'orders.read','orders.write','orders.transition','photos.read','photos.write',
  'delivery.read','delivery.assign','finance.read','finance.collect','finance.invoice',
  'finance.expense','whatsapp.read','whatsapp.send','reports.read','audit.read'
) WHERE r.code = 'ADMIN' ON CONFLICT DO NOTHING;

-- Bind MANAGER
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'users.read','buildings.read','customers.read','customers.write','services.read','services.write',
  'orders.read','orders.write','orders.transition','photos.read','photos.write',
  'delivery.read','delivery.assign','finance.read','whatsapp.read','whatsapp.send','reports.read'
) WHERE r.code = 'MANAGER' ON CONFLICT DO NOTHING;

-- Bind RECEPTION
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'buildings.read','customers.read','customers.write','services.read',
  'orders.read','orders.write','orders.transition','photos.read','photos.write',
  'delivery.read','finance.collect','finance.invoice','whatsapp.send'
) WHERE r.code = 'RECEPTION' ON CONFLICT DO NOTHING;

-- Bind SALES
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'buildings.read','customers.read','customers.write','services.read',
  'orders.read','orders.write','finance.read','finance.invoice','whatsapp.send'
) WHERE r.code = 'SALES' ON CONFLICT DO NOTHING;

-- Bind LAUNDRY_OPS
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'services.read','orders.read','orders.transition_ops','photos.read','photos.write'
) WHERE r.code = 'LAUNDRY_OPS' ON CONFLICT DO NOTHING;

-- Bind DELIVERY
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'delivery.read_own','delivery.update_own','orders.read_assigned',
  'photos.read_assigned','photos.write_assigned','finance.collect_cod'
) WHERE r.code = 'DELIVERY' ON CONFLICT DO NOTHING;

-- Bind ACCOUNTANT
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'buildings.read','customers.read','services.read','orders.read',
  'finance.read','finance.collect','finance.invoice','finance.expense','reports.read','whatsapp.read'
) WHERE r.code = 'ACCOUNTANT' ON CONFLICT DO NOTHING;

-- Bind CUSTOMER
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'profile.read_own','orders.read_own','photos.read_own','finance.read_own','loyalty.read_own'
) WHERE r.code = 'CUSTOMER' ON CONFLICT DO NOTHING;
