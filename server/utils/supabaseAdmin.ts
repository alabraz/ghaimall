import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedKeyFingerprint = '';

export function getSupabaseServerConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  return {
    url,
    publishableKey,
    secretKey,
    isAdminConfigured: Boolean(url && secretKey),
    isPublicConfigured: Boolean(url && publishableKey),
  };
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.isAdminConfigured) return null;

  const fingerprint = `${cfg.url}:${cfg.secretKey.slice(0, 8)}`;
  if (!cachedAdminClient || cachedKeyFingerprint !== fingerprint) {
    cachedAdminClient = createClient(cfg.url, cfg.secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedKeyFingerprint = fingerprint;
  }
  return cachedAdminClient;
}

export async function verifySupabaseAccessToken(accessToken: string): Promise<{
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  emailVerified: boolean;
}> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    console.error('[SupabaseAuth] verifySupabaseAccessToken failed: SUPABASE_URL or SUPABASE_SECRET_KEY is not configured');
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const { data, error } = await admin.auth.getUser(accessToken);
  if (error || !data?.user) {
    console.error('[SupabaseAuth] admin.auth.getUser rejected access token:', {
      message: error?.message || 'No user returned',
      status: (error as { status?: number } | null)?.status ?? null,
      code: (error as { code?: string } | null)?.code ?? null,
    });
    throw new Error(error?.message || 'INVALID_SUPABASE_TOKEN');
  }

  const u = data.user;
  const meta = (u.user_metadata || {}) as Record<string, unknown>;
  const fullName =
    typeof meta.full_name === 'string'
      ? meta.full_name
      : typeof meta.name === 'string'
        ? meta.name
        : null;

  return {
    id: u.id,
    email: u.email ? u.email.toLowerCase() : null,
    phone: u.phone || null,
    fullName,
    emailVerified: Boolean(u.email_confirmed_at),
  };
}

export async function provisionSupabaseAuthUser(params: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}): Promise<string | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin.auth.admin.createUser({
    email: params.email.toLowerCase(),
    password: params.password,
    email_confirm: true,
    user_metadata: {
      full_name: params.fullName,
      phone: params.phone || null,
    },
  });

  if (error || !data?.user) {
    return null;
  }
  return data.user.id;
}

export async function updateSupabaseAuthUser(
  supabaseUserId: string,
  params: { email?: string; password?: string; fullName?: string },
): Promise<boolean> {
  const admin = getSupabaseAdmin();
  if (!admin) return false;

  const { error } = await admin.auth.admin.updateUserById(supabaseUserId, {
    ...(params.email ? { email: params.email.toLowerCase(), email_confirm: true } : {}),
    ...(params.password ? { password: params.password } : {}),
    ...(params.fullName ? { user_metadata: { full_name: params.fullName } } : {}),
  });

  return !error;
}
