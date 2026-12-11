'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Loader2, Search, ShieldAlert, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, listMySessions, listUserSessions, revokeSession, type PlatformUser, type UserSession } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { PlatformUserSearchResults } from '@/components/platform-user-search';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function SessionRow({ session, onRevoked }: { session: UserSession; onRevoked: () => void }) {
  const mutation = useMutation({
    mutationFn: () => revokeSession(session.id),
    onSuccess: () => {
      toast.success('Session revoked');
      onRevoked();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not revoke this session')),
  });
  const revoked = !!session.revokedAt;
  const expired = new Date(session.expiresAt).getTime() < Date.now();

  return (
    <div className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2.5">
        {session.deviceInfo?.toLowerCase().includes('mobile') ? (
          <Smartphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        ) : (
          <Laptop className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
        <div>
          <p className="truncate text-sm font-medium">{session.deviceInfo ?? 'Unknown device'}</p>
          <p className="text-xs text-muted-foreground">
            {session.ipAddress ?? 'Unknown IP'} · last seen {new Date(session.lastSeenAt).toLocaleString()}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {revoked ? (
          <Badge variant="destructive">Revoked</Badge>
        ) : expired ? (
          <Badge variant="secondary">Expired</Badge>
        ) : (
          <Badge>Active</Badge>
        )}
        {!revoked && !expired && (
          <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Revoke
          </Button>
        )}
      </div>
    </div>
  );
}

function SessionList({ sessions, emptyMessage, onRevoked }: { sessions: UserSession[]; emptyMessage: string; onRevoked: () => void }) {
  if (!sessions.length) return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  return (
    <div className="divide-y divide-border">
      {sessions.map((s) => (
        <SessionRow key={s.id} session={s} onRevoked={onRevoked} />
      ))}
    </div>
  );
}

export default function PlatformSessionsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<PlatformUser | null>(null);

  const mySessions = useQuery({ queryKey: ['my-sessions'], queryFn: listMySessions, enabled: !!user?.isSuperAdmin });
  const userSessions = useQuery({
    queryKey: ['user-sessions', selectedUser?.id],
    queryFn: () => listUserSessions(selectedUser!.id),
    enabled: !!selectedUser,
  });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Session management is restricted to BusOS platform administrators.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Sessions" description="View and revoke active device sessions, for yourself or any user." />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">My sessions</CardTitle>
        </CardHeader>
        <CardContent>
          {mySessions.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : (
            <SessionList
              sessions={mySessions.data ?? []}
              emptyMessage="No sessions."
              onRevoked={() => queryClient.invalidateQueries({ queryKey: ['my-sessions'] })}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Look up a user&apos;s sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {selectedUser ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
              <div>
                <p className="text-sm font-medium">{selectedUser.fullName}</p>
                <p className="text-xs text-muted-foreground">{selectedUser.email ?? selectedUser.phone ?? selectedUser.id}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setSelectedUser(null)}>
                Change user
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by name or email…"
                  className="pl-8"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <PlatformUserSearchResults
                query={query}
                onSelect={(u) => {
                  setSelectedUser(u);
                  setQuery('');
                }}
              />
            </div>
          )}

          {selectedUser &&
            (userSessions.isLoading ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            ) : (
              <SessionList
                sessions={userSessions.data ?? []}
                emptyMessage="This user has no sessions."
                onRevoked={() => queryClient.invalidateQueries({ queryKey: ['user-sessions', selectedUser.id] })}
              />
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
