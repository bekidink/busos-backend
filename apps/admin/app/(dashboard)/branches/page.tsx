'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { createBranch, deactivateBranch, listBranches, reactivateBranch, updateBranch, type Branch } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const createSchema = z.object({
  name: z.string().min(2, 'Required'),
  code: z.string().min(2, 'Required'),
  city: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

const editSchema = z.object({
  name: z.string().min(2, 'Required'),
  code: z.string().min(2, 'Required'),
  city: z.string().optional(),
  address: z.string().optional(),
});
type EditForm = z.infer<typeof editSchema>;

function AddBranchDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<CreateForm>({ resolver: zodResolver(createSchema), defaultValues: { name: '', code: '', city: '' } });

  const mutation = useMutation({
    mutationFn: (values: CreateForm) => createBranch(values),
    onSuccess: () => {
      toast.success('Branch added');
      queryClient.invalidateQueries({ queryKey: ['branches'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not add branch'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Add branch
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add branch</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="code">Code</Label>
            <Input id="code" {...form.register('code')} />
            {form.formState.errors.code && <p className="text-xs text-destructive">{form.formState.errors.code.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="city">City</Label>
            <Input id="city" {...form.register('city')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Add branch
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditBranchDialog({ branch }: { branch: Branch }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: branch.name, code: branch.code, city: branch.city ?? '', address: branch.address ?? '' },
  });

  const mutation = useMutation({
    mutationFn: (values: EditForm) => updateBranch(branch.id, values),
    onSuccess: () => {
      toast.success('Branch updated');
      queryClient.invalidateQueries({ queryKey: ['branches'] });
      setOpen(false);
    },
    onError: () => toast.error('Could not update branch'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="icon-sm" variant="ghost"><Pencil /></Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit branch</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Name</Label>
            <Input id="edit-name" {...form.register('name')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-code">Code</Label>
            <Input id="edit-code" {...form.register('code')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-city">City</Label>
            <Input id="edit-city" {...form.register('city')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-address">Address</Label>
            <Input id="edit-address" {...form.register('address')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function BranchesPage() {
  const queryClient = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });

  const toggleActive = useMutation({
    mutationFn: (branch: Branch) => (branch.active ? deactivateBranch(branch.id) : reactivateBranch(branch.id)),
    onSuccess: () => {
      toast.success('Branch status updated');
      queryClient.invalidateQueries({ queryKey: ['branches'] });
    },
    onError: () => toast.error('Could not update branch status'),
  });

  const columns: ColumnDef<Branch>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'code', header: 'Code' },
    { accessorKey: 'city', header: 'City', cell: ({ row }) => row.original.city ?? '—' },
    { accessorKey: 'address', header: 'Address', cell: ({ row }) => row.original.address ?? '—' },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <EditBranchDialog branch={row.original} />
          <Button size="sm" variant="outline" disabled={toggleActive.isPending} onClick={() => toggleActive.mutate(row.original)}>
            {row.original.active ? 'Deactivate' : 'Reactivate'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Branches" description="Physical locations your staff and cashiers operate from." action={<AddBranchDialog />} />
      <DataTable columns={columns} data={branches.data ?? []} isLoading={branches.isLoading} emptyMessage="No branches yet." />
    </div>
  );
}
