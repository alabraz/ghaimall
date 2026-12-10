import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getActiveBearerToken } from './apiClient.ts';
import { isSupabaseClientConfigured, supabase } from './supabase.ts';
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [actor, setActor] = useState<ActorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

    const bootstrap = async () => {
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          const accessToken = data.session?.access_token;
          if (accessToken && active) {
            const exchanged = await apiRequest<{ actor: ActorSummary }>('/api/auth/session', {
              method: 'POST',
              body: JSON.stringify({ accessToken }),
            });
            if (active) {
              setActor(exchanged.actor);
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

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_IN' && session?.access_token) {
        try {
          const exchanged = await apiRequest<{ actor: ActorSummary }>('/api/auth/session', {
            method: 'POST',
            body: JSON.stringify({ accessToken: session.access_token }),
          });
          if (active) {
            setActor(exchanged.actor);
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

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadBackendActor]);

  const loginWithOfficialCredentials = useCallback(async (email: string, password: string) => {
    setError(null);
    const data = await apiRequest<{ actor: ActorSummary }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    setActor(data.actor);
    setLoading(false);
    return data.actor;
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadBackendActor();
  }, [loadBackendActor]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network issue on logout
    }
    if (supabase) {
      try {
        await supabase.auth.signOut();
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
        isSupabaseAuthEnabled: isSupabaseClientConfigured,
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
