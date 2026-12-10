import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare const __GH_SUPABASE_URL__: string | undefined;
declare const __GH_SUPABASE_PUBLISHABLE_KEY__: string | undefined;

const supabaseUrl = (
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof __GH_SUPABASE_URL__ !== 'undefined' ? __GH_SUPABASE_URL__ : '') ||
  ''
).trim();

const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  (typeof __GH_SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __GH_SUPABASE_PUBLISHABLE_KEY__ : '') ||
  ''
).trim();

export const isSupabaseClientConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = isSupabaseClientConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
