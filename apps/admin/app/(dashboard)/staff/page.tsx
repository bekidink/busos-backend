'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  createMembership,
  listBranches,
  listMemberships,
  reactivateMembership,
  suspendMembership,
  updateMembershipRole,
  type Membership,
  type MembershipRole,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const ROLES: MembershipRole[] = ['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER'];

const addStaffSchema = z.object({
  fullName: z.string().min(2, 'Required'),
  email: z.string().email('Enter a valid email'),
  phone: z.string().optional(),
  role: z.enum(['OWNER', 'ADMIN', 'DISPATCHER', 'CASHIER', 'CONDUCTOR', 'DRIVER']),
  temporaryPassword: z.string().optional(),
  branchId: z.string().optional(),
});
type AddStaffForm = z.infer<typeof addStaffSchema>;

function AddStaffDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  const form = useForm<AddStaffForm>({
    resolver: zodResolver(addStaffSchema),
    defaultValues: { fullName: '', email: '', phone: '', role: 'CASHIER', temporaryPassword: '', branchId: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: AddStaffForm) =>
      createMembership({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone || undefined,
        role: values.role,
        temporaryPassword: values.temporaryPassword || undefined,
        branchId: values.branchId || undefined,
      }),
    onSuccess: () => {
      toast.success('Staff member added');
      queryClient.invalidateQueries({ queryKey: ['memberships'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not add staff member'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Add staff
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add staff member</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full name</Label>
            <Input id="fullName" {...form.register('fullName')} />
            {form.formState.errors.fullName && <p className="text-xs text-destructive">{form.formState.errors.fullName.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" {...form.register('email')} />
            {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone (optional)</Label>
            <Input id="phone" {...form.register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={form.watch('role')} onValueChange={(v) => v && form.setValue('role', v as MembershipRole)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Branch (optional)</Label>
            <Select value={form.watch('branchId')} onValueChange={(v) => form.setValue('branchId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="No branch" />
              </SelectTrigger>
              <SelectContent>
                {branches.data?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="temporaryPassword">Temporary password (optional - leave blank if this person already has a BusOS account)</Label>
            <Input id="temporaryPassword" type="password" {...form.register('temporaryPassword')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add staff member
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function StaffPage() {
  const queryClient = useQueryClient();
  const memberships = useQuery({ queryKey: ['memberships'], queryFn: listMemberships });

  const roleMutation = useMutation({
    mutationFn: (vars: { membershipId: string; role: MembershipRole }) => updateMembershipRole(vars.membershipId, vars.role),
    onSuccess: () => {
      toast.success('Role updated');
      queryClient.invalidateQueries({ queryKey: ['memberships'] });
    },
    onError: () => toast.error('Could not update role'),
  });

  const statusMutation = useMutation({
    mutationFn: (membership: Membership) =>
      membership.status === 'ACTIVE' ? suspendMembership(membership.id) : reactivateMembership(membership.id),
    onSuccess: () => {
      toast.success('Status updated');
      queryClient.invalidateQueries({ queryKey: ['memberships'] });
    },
    onError: () => toast.error('Could not update status'),
  });

  const columns: ColumnDef<Membership>[] = [
    { accessorKey: 'user', header: 'Name', cell: ({ row }) => row.original.user.fullName },
    { id: 'email', header: 'Email', cell: ({ row }) => row.original.user.email ?? '—' },
    {
      id: 'role',
      header: 'Role',
      cell: ({ row }) => (
        <Select
          value={row.original.role}
          onValueChange={(v) => v && roleMutation.mutate({ membershipId: row.original.id, role: v as MembershipRole })}
        >
          <SelectTrigger size="sm" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((role) => (
              <SelectItem key={role} value={role}>
                {role}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    { id: 'branch', header: 'Branch', cell: ({ row }) => row.original.branch?.name ?? '—' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'ACTIVE' ? 'default' : 'secondary'}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <Button size="sm" variant="outline" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate(row.original)}>
          {row.original.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Staff" description="Who has access to this operator's back-office, and what they can do." action={<AddStaffDialog />} />
      <DataTable columns={columns} data={memberships.data ?? []} isLoading={memberships.isLoading} emptyMessage="No staff members yet." />
    </div>
  );
}
