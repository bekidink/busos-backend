'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  assignPlatformRole,
  listPlatformAdmins,
  listPlatformRoleCatalog,
  type PlatformAdminUser,
  type PlatformRole,
  type PlatformUser,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { PlatformUserSearchResults } from '@/components/platform-user-search';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function roleLabel(role: PlatformRole) {
  return role
    .replace('PLATFORM_', '')
    .split('_')
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(' ');
}

function RoleCatalogCard() {
  const catalog = useQuery({ queryKey: ['platform-role-catalog'], queryFn: listPlatformRoleCatalog });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Role catalog</CardTitle>
        <CardDescription>The fixed set of tenant-less platform-staff roles.</CardDescription>
      </CardHeader>
      <CardContent>
        {catalog.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : (
          <div className="flex flex-wrap gap-2">
            {catalog.data?.map((role) => (
              <Badge key={role} variant="outline">
                {roleLabel(role)}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AssignRoleRow({ admin, catalog }: { admin: PlatformAdminUser; catalog: PlatformRole[] }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (role: PlatformRole) => assignPlatformRole(admin.id, role),
    onSuccess: () => {
      toast.success('Role updated');
      queryClient.invalidateQueries({ queryKey: ['platform-admins'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update this role')),
  });

  return (
    <div className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium">{admin.fullName}</p>
        <p className="text-xs text-muted-foreground">{admin.email ?? admin.phone ?? admin.id}</p>
      </div>
      <div className="flex items-center gap-2">
        {admin.isSuperAdmin && <Badge>Super admin</Badge>}
        <Select value={admin.platformRole ?? undefined} onValueChange={(v) => v && mutation.mutate(v as PlatformRole)}>
          <SelectTrigger className="w-48" disabled={mutation.isPending}>
            <SelectValue placeholder="No role" />
          </SelectTrigger>
          <SelectContent>
            {catalog.map((role) => (
              <SelectItem key={role} value={role}>
                {roleLabel(role)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {mutation.isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
    </div>
  );
}

function AssignByUserSearch({ catalog }: { catalog: PlatformRole[] }) {
  const [query, setQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<PlatformUser | null>(null);
  const [role, setRole] = useState<PlatformRole | ''>('');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => assignPlatformRole(selectedUser!.id, role as PlatformRole),
    onSuccess: () => {
      toast.success('Platform role assigned');
      queryClient.invalidateQueries({ queryKey: ['platform-admins'] });
      setSelectedUser(null);
      setRole('');
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not assign this role')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Assign a platform role</CardTitle>
        <CardDescription>Search any user across every tenant and grant them a platform-staff role.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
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
              <Input placeholder="Search by name or email…" className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} />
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

        {selectedUser && (
          <div className="flex items-center gap-2">
            <Select value={role || undefined} onValueChange={(v) => setRole((v as PlatformRole) ?? '')}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Choose a role" />
              </SelectTrigger>
              <SelectContent>
                {catalog.map((r) => (
                  <SelectItem key={r} value={r}>
                    {roleLabel(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button disabled={!role || mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Assign
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function PlatformRolesPage() {
  const { user } = useAuth();
  const catalog = useQuery({ queryKey: ['platform-role-catalog'], queryFn: listPlatformRoleCatalog, enabled: !!user?.isSuperAdmin });
  const admins = useQuery({ queryKey: ['platform-admins'], queryFn: listPlatformAdmins, enabled: !!user?.isSuperAdmin });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Platform role management is restricted to BusOS platform administrators.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Platform roles" description="The platform-staff role catalog, current holders, and role assignment." />

      <RoleCatalogCard />

      <AssignByUserSearch catalog={catalog.data ?? []} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Current platform admins</CardTitle>
        </CardHeader>
        <CardContent>
          {admins.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : !admins.data?.length ? (
            <p className="text-sm text-muted-foreground">No one holds a platform role yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {admins.data.map((a) => (
                <AssignRoleRow key={a.id} admin={a} catalog={catalog.data ?? []} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
