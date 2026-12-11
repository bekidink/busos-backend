'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { login as apiLogin, logout as apiLogout, refreshSession, setAuthToken, setUnauthorizedHandler, type LoginResult } from './api';

const STORAGE_KEY = 'busos:admin:session';

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: LoginResult['user'];
}

interface AuthState {
  user: LoginResult['user'] | null;
  ready: boolean;
  signIn: (identifier: string, password: string, tenantSlug?: string) => Promise<void>;
  /** Stores an already-issued session (e.g. from registerTenant) without making another auth call. */
  completeSession: (result: LoginResult) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function load(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as StoredSession) : null;
}

function save(session: StoredSession) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function clear() {
  localStorage.removeItem(STORAGE_KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LoginResult['user'] | null>(null);
  const [ready, setReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setUnauthorizedHandler(async () => {
      const session = load();
      if (!session) return null;
      try {
        const refreshed = await refreshSession(session.refreshToken);
        const next: StoredSession = { ...session, accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken, expiresAt: Date.now() + refreshed.expiresIn * 1000 };
        save(next);
        setAuthToken(next.accessToken);
        return next.accessToken;
      } catch {
        clear();
        setAuthToken(null);
        setUser(null);
        router.push('/login');
        return null;
      }
    });

    const session = load();
    if (session) {
      setAuthToken(session.accessToken);
      setUser(session.user);
    }
    setReady(true);
  }, [router]);

  function completeSession(result: LoginResult) {
    const session: StoredSession = {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresAt: Date.now() + result.expiresIn * 1000,
      user: result.user,
    };
    save(session);
    setAuthToken(session.accessToken);
    setUser(session.user);
  }

  async function signIn(identifier: string, password: string, tenantSlug?: string) {
    completeSession(await apiLogin(identifier, password, tenantSlug));
  }

  async function signOut() {
    try {
      await apiLogout();
    } catch {
      // best-effort: still clear the local session even if the server call fails
    }
    clear();
    setAuthToken(null);
    setUser(null);
    router.push('/login');
  }

  return <AuthContext.Provider value={{ user, ready, signIn, completeSession, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
