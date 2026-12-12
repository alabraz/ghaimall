import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare const __GH_SUPABASE_URL__: string | undefined;
declare const __GH_SUPABASE_PUBLISHABLE_KEY__: string | undefined;

const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;

const buildTimeUrl = (
  metaEnv?.VITE_SUPABASE_URL ||
  (typeof __GH_SUPABASE_URL__ !== 'undefined' ? __GH_SUPABASE_URL__ : '') ||
  ''
).trim();

const buildTimePublishableKey = (
  metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  (typeof __GH_SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __GH_SUPABASE_PUBLISHABLE_KEY__ : '') ||
  ''
).trim();

export let isSupabaseClientConfigured = Boolean(buildTimeUrl && buildTimePublishableKey);

function createSupabaseBrowserClient(url: string, publishableKey: string): SupabaseClient {
  return createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

let cachedClient: SupabaseClient | null = isSupabaseClientConfigured
  ? createSupabaseBrowserClient(buildTimeUrl, buildTimePublishableKey)
  : null;

export const supabase: SupabaseClient | null = cachedClient;

export function getSupabaseClient(): SupabaseClient | null {
  return cachedClient;
}

let runtimeInitPromise: Promise<SupabaseClient | null> | null = null;

export async function getOrInitSupabaseClient(): Promise<SupabaseClient | null> {
  if (cachedClient) return cachedClient;
  if (runtimeInitPromise) return runtimeInitPromise;

  runtimeInitPromise = (async () => {
    try {
      const response = await fetch('/api/auth/config', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'ghayma-spa' },
      });
      if (!response.ok) return null;
      const cfg = (await response.json()) as {
        supabaseConfigured?: boolean;
        supabaseUrl?: string | null;
        supabasePublishableKey?: string | null;
      };
      if (cfg.supabaseConfigured && cfg.supabaseUrl && cfg.supabasePublishableKey) {
        cachedClient = createSupabaseBrowserClient(cfg.supabaseUrl, cfg.supabasePublishableKey);
        isSupabaseClientConfigured = true;
        return cachedClient;
      }
      return null;
    } catch {
      return null;
    } finally {
      runtimeInitPromise = null;
    }
  })();

  return runtimeInitPromise;
}
