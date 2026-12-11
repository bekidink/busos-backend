'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  grantPlatformManager,
  listAllTenants,
  listPlatformManagers,
  revokePlatformManager,
  updateTenantStatus,
  type PlatformManager,
  type PlatformTenant,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const statusTone: Record<PlatformTenant['status'], 'default' | 'secondary' | 'destructive'> = {
  ACTIVE: 'default',
  SANDBOX: 'secondary',
  SUSPENDED: 'destructive',
};

const grantSchema = z.object({ email: z.string().email('Enter a valid email') });
type GrantForm = z.infer<typeof grantSchema>;

function GrantManagerDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<GrantForm>({ resolver: zodResolver(grantSchema), defaultValues: { email: '' } });

  const mutation = useMutation({
    mutationFn: (values: GrantForm) => grantPlatformManager(values.email),
    onSuccess: () => {
      toast.success('Platform access granted');
      queryClient.invalidateQueries({ queryKey: ['platform-managers'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not grant access - the user must already have a BusOS account.')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Grant access</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Grant platform manager access</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="manager-email">Email</Label>
            <Input id="manager-email" type="email" {...form.register('email')} />
            <p className="text-xs text-muted-foreground">The person must already have a BusOS account under any tenant.</p>
            {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Grant access
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RevokeManagerButton({ manager }: { manager: PlatformManager }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => revokePlatformManager(manager.id),
    onSuccess: (result) => {
      toast.success(result.warning || 'Platform access revoked');
      queryClient.invalidateQueries({ queryKey: ['platform-managers'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not revoke access')),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm">Revoke</Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke platform access for {manager.fullName}?</AlertDialogTitle>
          <AlertDialogDescription>
            They&apos;ll keep whatever tenant memberships they already have, but lose cross-tenant platform management access.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" onClick={() => mutation.mutate()} />}>Revoke</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default function PlatformPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants, enabled: !!user?.isSuperAdmin });
  const managers = useQuery({ queryKey: ['platform-managers'], queryFn: listPlatformManagers, enabled: !!user?.isSuperAdmin });

  const statusMutation = useMutation({
    mutationFn: (vars: { tenantId: string; status: PlatformTenant['status'] }) => updateTenantStatus(vars.tenantId, vars.status),
    onSuccess: () => {
      toast.success('Tenant status updated');
      queryClient.invalidateQueries({ queryKey: ['platform-tenants'] });
    },
    onError: () => toast.error('Could not update tenant status'),
  });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Platform management is restricted to BusOS super-admins.</p>
      </div>
    );
  }

  const columns: ColumnDef<PlatformTenant>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'slug', header: 'Slug' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={statusTone[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'size',
      header: 'Staff / Branches',
      cell: ({ row }) => `${row.original._count.memberships} / ${row.original._count.branches}`,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const t = row.original;
        return (
          <div className="flex gap-2">
            {t.status !== 'ACTIVE' && (
              <Button size="sm" variant="outline" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ tenantId: t.id, status: 'ACTIVE' })}>
                Activate
              </Button>
            )}
            {t.status !== 'SUSPENDED' && (
              <Button
                size="sm"
                variant="outline"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate({ tenantId: t.id, status: 'SUSPENDED' })}
              >
                Suspend
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Platform" description="Every operator tenant on BusOS, regardless of status." />
      <DataTable columns={columns} data={tenants.data ?? []} isLoading={tenants.isLoading} emptyMessage="No tenants." />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Platform managers</CardTitle>
          <GrantManagerDialog />
        </CardHeader>
        <CardContent>
          {managers.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : !managers.data?.length ? (
            <p className="text-sm text-muted-foreground">No platform managers yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {managers.data.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-medium">{m.fullName}</p>
                    <p className="text-xs text-muted-foreground">{m.email}</p>
                  </div>
                  <RevokeManagerButton manager={m} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
