'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { startGuestSession, type GuestSession } from '@/lib/api';

interface SessionState {
  token: string;
  tenant: GuestSession['tenant'];
}

const SessionContext = createContext<SessionState | null>(null);

function storageKey(tenantSlug: string) {
  return `busos:guest:${tenantSlug}`;
}

export function GuestSessionProvider({ tenantSlug, children }: { tenantSlug: string; children: React.ReactNode }) {
  const [state, setState] = useState<SessionState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const cached = sessionStorage.getItem(storageKey(tenantSlug));
      if (cached) {
        const parsed = JSON.parse(cached) as { token: string; tenant: GuestSession['tenant']; expiresAt: number };
        if (parsed.expiresAt > Date.now() + 30_000) {
          setState({ token: parsed.token, tenant: parsed.tenant });
          return;
        }
      }
      try {
        const session = await startGuestSession(tenantSlug);
        if (cancelled) return;
        sessionStorage.setItem(
          storageKey(tenantSlug),
          JSON.stringify({ token: session.accessToken, tenant: session.tenant, expiresAt: Date.now() + session.expiresIn * 1000 }),
        );
        setState({ token: session.accessToken, tenant: session.tenant });
      } catch {
        if (!cancelled) setError(`Could not find an operator with the code "${tenantSlug}".`);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [tenantSlug]);

  if (error) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-foreground">{error}</p>
        <a href="/" className="text-primary underline">
          Try another operator
        </a>
      </div>
    );
  }

  if (!state) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading...</div>;
  }

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useGuestSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useGuestSession must be used within GuestSessionProvider');
  return ctx;
}
