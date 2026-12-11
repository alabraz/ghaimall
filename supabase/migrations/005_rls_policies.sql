-- ============================================================================
-- Migration 005: Row Level Security (RLS) Policies for Supabase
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
