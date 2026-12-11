'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  getRolePermissions,
  updateRolePermissions,
  PERMISSIONS,
  type MembershipRole,
  type Permission,
  type RolePermissions,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const ROLES: MembershipRole[] = ['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER'];

const PERMISSION_LABELS: Record<Permission, string> = {
  MANAGE_STAFF: 'Manage staff',
  MANAGE_BRANCHES: 'Manage branches',
  MANAGE_NETWORK: 'Manage network (stops & routes)',
  MANAGE_FLEET: 'Manage fleet (vehicles & crew)',
  MANAGE_TRIPS: 'Manage trips',
  MANAGE_PRICING: 'Manage pricing',
  MANAGE_SALES: 'Manage sales (brokers & agents)',
  VIEW_FINANCE: 'View finance',
  MANAGE_FINANCE: 'Manage finance',
  CHECK_IN: 'Check in passengers',
  MANAGE_SUPPORT: 'Manage support tickets',
  VIEW_REPORTS: 'View reports',
  MANAGE_KYC: 'Manage KYC',
  MANAGE_PARCELS: 'Manage parcels',
};

function RoleCard({ role, initial }: { role: MembershipRole; initial: Permission[] }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<Permission>>(new Set(initial));

  useEffect(() => {
    setSelected(new Set(initial));
    // Only re-sync when the server value for this role actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.join(',')]);

  const mutation = useMutation({
    mutationFn: () => updateRolePermissions(role, Array.from(selected)),
    onSuccess: () => {
      toast.success(`${role} permissions saved`);
      queryClient.invalidateQueries({ queryKey: ['role-permissions'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not save permissions')),
  });

  function toggle(permission: Permission) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-base">{role}</CardTitle>
          {(role === 'OWNER' || role === 'ADMIN') && (
            <CardDescription>Removing tenant-management permissions from this role could lock staff out of managing the tenant.</CardDescription>
          )}
        </div>
        <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending && <Loader2 className="animate-spin" />}
          Save
        </Button>
      </CardHeader>
      <CardContent className="grid gap-2.5 sm:grid-cols-2">
        {PERMISSIONS.map((permission) => (
          <label key={permission} className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={selected.has(permission)} onCheckedChange={() => toggle(permission)} />
            <span>{PERMISSION_LABELS[permission]}</span>
          </label>
        ))}
      </CardContent>
    </Card>
  );
}

export default function PermissionsPage() {
  const permissions = useQuery({ queryKey: ['role-permissions'], queryFn: getRolePermissions });

  return (
    <div className="space-y-6">
      <PageHeader title="Permissions" description="Customize which permissions each role has in your tenant." />
      {permissions.isLoading ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="space-y-4">
          {ROLES.map((role) => (
            <RoleCard key={role} role={role} initial={(permissions.data as RolePermissions | undefined)?.[role] ?? []} />
          ))}
        </div>
      )}
    </div>
  );
}
