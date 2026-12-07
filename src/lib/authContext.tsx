import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signOut } from './firebase.ts';
import {
  apiRequest,
  getActiveBearerToken,
  hasSessionBearerToken,
  setSessionBearerToken,
} from './apiClient.ts';
import type { RoleCode } from '../utils/domainRules.ts';

export interface ActorSummary {
  profileId: string;
  firebaseUid: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  accountType: string;
  roles: RoleCode[];
  employeeId: string | null;
  customerId: string | null;
}

interface AuthContextValue {
  firebaseUser: User | null;
  actor: ActorSummary | null;
  loading: boolean;
  error: string | null;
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [actor, setActor] = useState<ActorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBackendActor = useCallback(async (user: User | null) => {
    if (!user && !hasSessionBearerToken()) {
      setActor(null);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      const data = await apiRequest<{ actor: ActorSummary }>('/api/portal/me', {
        requireAuthToken: true,
      });
      setActor(data.actor);
      setError(null);
    } catch (err) {
      setSessionBearerToken(null);
      setActor(null);
      setError(err instanceof Error ? err.message : 'تعذر مزامنة الحساب');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setSessionBearerToken(null);
        setLoading(true);
        void loadBackendActor(user);
      } else if (!hasSessionBearerToken()) {
        setLoading(true);
        void loadBackendActor(null);
      } else {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [loadBackendActor]);

  const loginWithOfficialCredentials = useCallback(async (email: string, password: string) => {
    setError(null);
    const data = await apiRequest<{ token: string; actor: ActorSummary }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    setSessionBearerToken(data.token);
    setActor(data.actor);
    setLoading(false);
    return data.actor;
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadBackendActor(auth.currentUser);
  }, [loadBackendActor]);

  const logout = useCallback(async () => {
    setSessionBearerToken(null);
    try {
      await signOut(auth);
    } catch {
      // Ignore if signed in purely with official email session
    }
    setActor(null);
    setError(null);
  }, []);

  const isStaff = Boolean(actor?.roles.some((r) => STAFF_ROLES.includes(r)));

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        actor,
        loading,
        error,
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
