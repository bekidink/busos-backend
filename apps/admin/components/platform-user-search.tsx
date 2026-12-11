'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listPlatformUsers, type PlatformUser } from '@/lib/api';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Live search-as-you-type results for `GET /platform-admin/users?q=`, used wherever a platform
 * admin needs to pick an arbitrary cross-tenant user (session lookup, role assignment, …). */
export function PlatformUserSearchResults({ query, onSelect }: { query: string; onSelect: (user: PlatformUser) => void }) {
  const debounced = useDebouncedValue(query, 350);
  const search = useQuery({
    queryKey: ['platform-users-search', debounced],
    queryFn: () => listPlatformUsers({ q: debounced, limit: 8 }),
    enabled: debounced.trim().length >= 2,
  });

  if (debounced.trim().length < 2) return null;
  if (search.isLoading) return <p className="py-2 text-sm text-muted-foreground">Searching…</p>;
  if (!search.data?.items.length) return <p className="py-2 text-sm text-muted-foreground">No users match &ldquo;{debounced}&rdquo;.</p>;

  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      {search.data.items.map((u) => (
        <button
          key={u.id}
          type="button"
          onClick={() => onSelect(u)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
        >
          <div>
            <p className="font-medium">{u.fullName}</p>
            <p className="text-xs text-muted-foreground">{u.email ?? u.phone ?? u.id}</p>
          </div>
          {u.memberships[0] && (
            <span className="text-xs text-muted-foreground">
              @{u.memberships[0].tenant.slug} · {u.memberships[0].role}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
