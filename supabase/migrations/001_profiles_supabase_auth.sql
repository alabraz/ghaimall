-- ============================================================================
-- Migration 001: Supabase Auth Profile Transition (Non-Destructive)
-- ============================================================================

ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS supabase_user_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'profiles_supabase_user_id_unique'
  ) THEN
    CREATE UNIQUE INDEX profiles_supabase_user_id_unique
      ON public.profiles(supabase_user_id)
      WHERE supabase_user_id IS NOT NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'firebase_uid'
  ) THEN
    ALTER TABLE public.profiles ALTER COLUMN firebase_uid DROP NOT NULL;
  END IF;
END $$;
