-- ============================================================================
-- GHAIMA LAUNDRY (غيمة لوندري) — ADMIN BOOTSTRAP SEED FOR SUPABASE AUTH
-- Run AFTER full_schema.sql (or migrations 001..007).
-- Only the Supabase Auth UID below needs to be changed if provisioning another admin.
-- Safe to re-run (Idempotent).
-- ============================================================================

-- 1. Ensure system RBAC roles exist even if Node.js auto-seed has not run yet
INSERT INTO public.roles (code, name_ar, name_en, description, is_system) VALUES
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

INSERT INTO public.permissions (code, module, description_ar) VALUES
  ('*', 'system', 'كامل صلاحيات النظام')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.code = 'SUPER_ADMIN' AND p.code = '*'
ON CONFLICT DO NOTHING;

-- 2. Link the Supabase Auth user UID to an active Admin profile + RBAC roles + employee record
DO $$
DECLARE
  v_supabase_uid UUID := '74ea490b-9de2-4245-a46b-29801683ae44';
  v_auth_email TEXT;
  v_auth_name TEXT;
  v_auth_phone TEXT;
  v_profile_id UUID;
  v_super_admin_role_id INTEGER;
  v_admin_role_id INTEGER;
BEGIN
  -- Fetch user details from Supabase Auth (auth.users)
  IF to_regclass('auth.users') IS NOT NULL THEN
    SELECT
      lower(u.email),
      COALESCE(
        NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''),
        NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
        split_part(COALESCE(u.email, 'admin@ghaymalaundary.store'), '@', 1)
      ),
      NULLIF(trim(u.phone), '')
    INTO v_auth_email, v_auth_name, v_auth_phone
    FROM auth.users u
    WHERE u.id = v_supabase_uid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Supabase Auth user with UID % was not found in auth.users. Create the user in Authentication -> Users first.', v_supabase_uid;
    END IF;
  ELSE
    RAISE EXCEPTION 'auth.users table is not available in this database. Run this script in Supabase SQL Editor.';
  END IF;

  -- Find existing profile by supabase_user_id first, then fallback to official email
  SELECT p.id INTO v_profile_id
  FROM public.profiles p
  WHERE p.supabase_user_id = v_supabase_uid
  LIMIT 1;

  IF v_profile_id IS NULL AND v_auth_email IS NOT NULL THEN
    SELECT p.id INTO v_profile_id
    FROM public.profiles p
    WHERE lower(p.email) = lower(v_auth_email)
    LIMIT 1;
  END IF;

  IF v_profile_id IS NOT NULL THEN
    UPDATE public.profiles
    SET
      supabase_user_id = v_supabase_uid,
      email = COALESCE(v_auth_email, email),
      full_name = COALESCE(NULLIF(v_auth_name, ''), full_name),
      phone = COALESCE(v_auth_phone, phone),
      account_type = 'ADMIN',
      role = 'admin',
      is_active = TRUE,
      updated_at = NOW()
    WHERE id = v_profile_id;
  ELSE
    INSERT INTO public.profiles (
      supabase_user_id,
      full_name,
      email,
      phone,
      phone_verified,
      phone_verification_method,
      account_type,
      role,
      is_active
    ) VALUES (
      v_supabase_uid,
      COALESCE(NULLIF(v_auth_name, ''), 'مدير النظام'),
      v_auth_email,
      v_auth_phone,
      v_auth_phone IS NOT NULL,
      'supabase_auth',
      'ADMIN',
      'admin',
      TRUE
    )
    RETURNING id INTO v_profile_id;
  END IF;

  -- Bind SUPER_ADMIN and ADMIN roles in user_roles (used by backend RBAC middleware)
  SELECT id INTO v_super_admin_role_id FROM public.roles WHERE code = 'SUPER_ADMIN';
  SELECT id INTO v_admin_role_id FROM public.roles WHERE code = 'ADMIN';

  IF v_super_admin_role_id IS NOT NULL THEN
    INSERT INTO public.user_roles (profile_id, role_id, assigned_by_profile_id)
    VALUES (v_profile_id, v_super_admin_role_id, v_profile_id)
    ON CONFLICT (profile_id, role_id) DO NOTHING;
  END IF;

  IF v_admin_role_id IS NOT NULL THEN
    INSERT INTO public.user_roles (profile_id, role_id, assigned_by_profile_id)
    VALUES (v_profile_id, v_admin_role_id, v_profile_id)
    ON CONFLICT (profile_id, role_id) DO NOTHING;
  END IF;

  -- Ensure linked active employee record exists for operational/admin actions
  INSERT INTO public.employees (
    profile_id,
    employee_code,
    job_title,
    department,
    branch,
    can_create_employees,
    can_create_customers,
    financial_access_scope,
    is_active
  ) VALUES (
    v_profile_id,
    'GHM-ADMIN-' || upper(substr(replace(v_profile_id::text, '-', ''), 1, 6)),
    'المدير العام للنظام',
    'الإدارة العامة',
    'دار السلام - بغداد',
    TRUE,
    TRUE,
    'full',
    TRUE
  )
  ON CONFLICT (profile_id) DO UPDATE SET
    can_create_employees = TRUE,
    can_create_customers = TRUE,
    financial_access_scope = 'full',
    is_active = TRUE,
    updated_at = NOW();
END $$;

-- 3. Verification output for the seeded Admin account
SELECT
  p.id AS profile_id,
  p.supabase_user_id,
  p.email,
  p.full_name,
  p.account_type,
  p.role,
  p.is_active,
  COALESCE(array_agg(r.code ORDER BY r.id) FILTER (WHERE r.code IS NOT NULL), ARRAY[]::text[]) AS assigned_roles
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.profile_id = p.id
LEFT JOIN public.roles r ON r.id = ur.role_id
WHERE p.supabase_user_id = '74ea490b-9de2-4245-a46b-29801683ae44'
GROUP BY p.id, p.supabase_user_id, p.email, p.full_name, p.account_type, p.role, p.is_active;
