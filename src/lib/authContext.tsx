import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, getActiveBearerToken } from './apiClient.ts';
import {
  getOrInitSupabaseClient,
  getSupabaseClient,
  isSupabaseClientConfigured,
} from './supabase.ts';
import type { RoleCode } from '../utils/domainRules.ts';

export interface ActorSummary {
  profileId: string;
  supabaseUserId: string | null;
  email: string | null;
  phone: string | null;
  fullName: string;
  accountType: string;
  roles: RoleCode[];
  employeeId: string | null;
  customerId: string | null;
}

interface AuthContextValue {
  actor: ActorSummary | null;
  loading: boolean;
  error: string | null;
  isSupabaseAuthEnabled: boolean;
  loginWithOfficialCredentials: (email: string, password: string) => Promise<ActorSummary>;
  refreshProfile: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  logout: () => Promise<void>;
  isStaff: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STAFF_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTION',
  'SALES',
  'LAUNDRY_OPS',
  'DELIVERY',
  'ACCOUNTANT',
];

function translateSupabaseSignInError(message: string): string {
  if (/email not confirmed/i.test(message)) {
    return 'البريد الإلكتروني غير مؤكد في Supabase Auth بعد؛ يرجى تأكيده أو تفعيله من لوحة Supabase.';
  }
  if (/too many requests|rate limit/i.test(message)) {
    return 'تم تجاوز عدد محاولات تسجيل الدخول المسموحة؛ يرجى المحاولة لاحقاً';
  }
  return message || 'تعذر التحقق من بيانات Supabase Auth';
}

function isSupabaseInvalidCredentialsError(err: { message?: string; status?: number }): boolean {
  const msg = (err.message || '').toLowerCase();
  return (
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials') ||
    err.status === 400
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [actor, setActor] = useState<ActorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [supabaseEnabled, setSupabaseEnabled] = useState(isSupabaseClientConfigured);
  const inFlightExchangeRef = useRef<Map<string, Promise<ActorSummary>>>(new Map());

  const exchangeSupabaseSession = useCallback(async (accessToken: string): Promise<ActorSummary> => {
    const existing = inFlightExchangeRef.current.get(accessToken);
    if (existing) return existing;

    const promise = apiRequest<{ actor: ActorSummary }>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ accessToken }),
    })
      .then((res) => res.actor)
      .finally(() => {
        inFlightExchangeRef.current.delete(accessToken);
      });

    inFlightExchangeRef.current.set(accessToken, promise);
    return promise;
  }, []);

  const loadBackendActor = useCallback(async () => {
    try {
      const data = await apiRequest<{ actor: ActorSummary | null }>('/api/auth/me');
      setActor(data.actor ?? null);
      setError(null);
    } catch (err) {
      setActor(null);
      setError(err instanceof Error ? err.message : 'تعذر مزامنة الحساب');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribeAuthListener: (() => void) | null = null;

    const bootstrap = async () => {
      const client = await getOrInitSupabaseClient();
      if (!active) return;

      if (client) {
        setSupabaseEnabled(true);
        const { data: sub } = client.auth.onAuthStateChange(async (event, session) => {
          if (!active) return;
          if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token) {
            try {
              const resolvedActor = await exchangeSupabaseSession(session.access_token);
              if (active) {
                setActor(resolvedActor);
                setError(null);
                setLoading(false);
              }
            } catch (err) {
              if (active) {
                setActor(null);
                setError(err instanceof Error ? err.message : 'الحساب غير مسجل لدى الإدارة');
                setLoading(false);
              }
            }
          } else if (event === 'SIGNED_OUT') {
            if (active) {
              setActor(null);
              setLoading(false);
            }
          }
        });
        unsubscribeAuthListener = () => sub.subscription.unsubscribe();

        try {
          const { data } = await client.auth.getSession();
          const accessToken = data.session?.access_token;
          if (accessToken && active) {
            const resolvedActor = await exchangeSupabaseSession(accessToken);
            if (active) {
              setActor(resolvedActor);
              setError(null);
              setLoading(false);
              return;
            }
          }
        } catch (err) {
          if (active) {
            setError(err instanceof Error ? err.message : 'تعذر مزامنة جلسة Supabase');
          }
        }
      }

      if (active) {
        await loadBackendActor();
      }
    };

    void bootstrap();

    return () => {
      active = false;
      unsubscribeAuthListener?.();
    };
  }, [exchangeSupabaseSession, loadBackendActor]);

  const loginWithOfficialCredentials = useCallback(
    async (email: string, password: string): Promise<ActorSummary> => {
      setError(null);
      const trimmedEmail = email.trim();
      const client = await getOrInitSupabaseClient();

      if (client) {
        setSupabaseEnabled(true);
        const { data: supaData, error: supaError } = await client.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (!supaError && supaData.session?.access_token) {
          const resolvedActor = await exchangeSupabaseSession(supaData.session.access_token);
          setActor(resolvedActor);
          setLoading(false);
          return resolvedActor;
        }

        if (supaError && !isSupabaseInvalidCredentialsError(supaError)) {
          throw new Error(translateSupabaseSignInError(supaError.message));
        }
      }

      // Local apartment credential fallback strictly handles non-Supabase residential CUSTOMER profiles.
      // Staff/Admin or Supabase-linked profiles never enter the local password_hash path on the server.
      const data = await apiRequest<{ actor: ActorSummary }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      setActor(data.actor);
      setLoading(false);
      return data.actor;
    },
    [exchangeSupabaseSession],
  );

  const refreshProfile = useCallback(async () => {
    await loadBackendActor();
  }, [loadBackendActor]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network issue on logout
    }
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut();
      } catch {
        // ignore
      }
    }
    setActor(null);
    setError(null);
  }, []);

  const isStaff = Boolean(actor?.roles.some((r) => STAFF_ROLES.includes(r)));

  return (
    <AuthContext.Provider
      value={{
        actor,
        loading,
        error,
        isSupabaseAuthEnabled: supabaseEnabled,
        loginWithOfficialCredentials,
        refreshProfile,
        getIdToken: getActiveBearerToken,
        logout,
        isStaff,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
