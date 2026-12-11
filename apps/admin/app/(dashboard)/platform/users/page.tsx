'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import { listPlatformUsers, type MembershipRole, type PlatformUser } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MEMBERSHIP_ROLES: MembershipRole[] = ['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER'];
const ANY = '__any__';
const PAGE_SIZE = 20;

export default function PlatformUsersPage() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [role, setRole] = useState<MembershipRole | ''>('');
  const [status, setStatus] = useState<'ACTIVE' | 'SUSPENDED' | ''>('');
  const [page, setPage] = useState(1);

  const filters = {
    q: q || undefined,
    tenantSlug: tenantSlug || undefined,
    role: role || undefined,
    status: status || undefined,
    page,
    limit: PAGE_SIZE,
  };

  const users = useQuery({
    queryKey: ['platform-users', filters],
    queryFn: () => listPlatformUsers(filters),
    enabled: !!user?.isSuperAdmin,
  });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Cross-tenant user search is restricted to BusOS platform administrators.</p>
      </div>
    );
  }

  const meta = users.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  const columns: ColumnDef<PlatformUser>[] = [
    {
      accessorKey: 'fullName',
      header: 'Name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.fullName}</p>
          <p className="text-xs text-muted-foreground">{row.original.email ?? row.original.phone ?? '—'}</p>
        </div>
      ),
    },
    {
      id: 'memberships',
      header: 'Tenants',
      cell: ({ row }) =>
        row.original.memberships.length ? (
          <div className="flex flex-wrap gap-1">
            {row.original.memberships.map((m) => (
              <Badge key={m.tenant.id} variant={m.status === 'ACTIVE' ? 'outline' : 'destructive'}>
                @{m.tenant.slug} · {m.role}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'platform',
      header: 'Platform',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.isSuperAdmin && <Badge>Super admin</Badge>}
          {row.original.platformRole && <Badge variant="secondary">{row.original.platformRole}</Badge>}
          {!row.original.isSuperAdmin && !row.original.platformRole && <span className="text-muted-foreground">—</span>}
        </div>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: 'Joined',
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString(),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="All users" description="Search and filter every user across every tenant on BusOS." />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1 space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Search</label>
          <Input
            placeholder="Name or email…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="min-w-40 space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Tenant slug</label>
          <Input
            placeholder="e.g. selam-bus"
            value={tenantSlug}
            onChange={(e) => {
              setTenantSlug(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Membership role</label>
          <Select
            value={role || ANY}
            onValueChange={(v) => {
              setRole(v && v !== ANY ? (v as MembershipRole) : '');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Any role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any role</SelectItem>
              {MEMBERSHIP_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Status</label>
          <Select
            value={status || ANY}
            onValueChange={(v) => {
              setStatus(v && v !== ANY ? (v as 'ACTIVE' | 'SUSPENDED') : '');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Any status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any status</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="SUSPENDED">Suspended</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable columns={columns} data={users.data?.items ?? []} isLoading={users.isLoading} emptyMessage="No users match these filters." />

      {meta && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <p>
            {meta.total} user{meta.total === 1 ? '' : 's'} · page {meta.page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft />
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
