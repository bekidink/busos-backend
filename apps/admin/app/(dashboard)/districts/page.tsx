'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  cancelDistrict,
  createDistrict,
  listDistricts,
  reactivateDistrict,
  updateDistrict,
  type District,
  type DistrictStatus,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const districtSchema = z.object({
  name: z.string().min(1, 'Required'),
  description: z.string().optional(),
  active: z.boolean(),
});
type DistrictForm = z.infer<typeof districtSchema>;

function DistrictFormFields({ form }: { form: ReturnType<typeof useForm<DistrictForm>> }) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" {...form.register('name')} />
        {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea id="description" {...form.register('description')} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={form.watch('active')} onCheckedChange={(checked) => form.setValue('active', checked === true)} />
        Active
      </label>
    </>
  );
}

function CreateDistrictDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<DistrictForm>({ resolver: zodResolver(districtSchema), defaultValues: { name: '', description: '', active: true } });

  const mutation = useMutation({
    mutationFn: (values: DistrictForm) => createDistrict(values),
    onSuccess: () => {
      toast.success('District created');
      queryClient.invalidateQueries({ queryKey: ['districts'] });
      form.reset({ name: '', description: '', active: true });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not create district')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Create district
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create district</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <DistrictFormFields form={form} />
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Create district
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDistrictDialog({ district }: { district: District }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<DistrictForm>({
    resolver: zodResolver(districtSchema),
    defaultValues: { name: district.name, description: district.description ?? '', active: district.active },
  });

  const mutation = useMutation({
    mutationFn: (values: DistrictForm) => updateDistrict(district.id, values),
    onSuccess: () => {
      toast.success('District updated');
      queryClient.invalidateQueries({ queryKey: ['districts'] });
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update district')),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) form.reset({ name: district.name, description: district.description ?? '', active: district.active });
      }}
    >
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-sm" onClick={(e) => e.stopPropagation()}>
            <Pencil />
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit district</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <DistrictFormFields form={form} />
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SuspendDistrictDialog({ district }: { district: District }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => cancelDistrict(district.id, reason),
    onSuccess: () => {
      toast.success('District suspended');
      queryClient.invalidateQueries({ queryKey: ['districts'] });
      setReason('');
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not suspend district')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" onClick={(e) => e.stopPropagation()}>
            Suspend
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suspend {district.name}?</DialogTitle>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reason">Reason</Label>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this district being suspended?" />
        </div>
        <DialogFooter>
          <Button variant="destructive" disabled={reason.trim().length < 1 || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Suspend
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReactivateButton({ district }: { district: District }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => reactivateDistrict(district.id),
    onSuccess: () => {
      toast.success('District reactivated');
      queryClient.invalidateQueries({ queryKey: ['districts'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not reactivate district')),
  });

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={mutation.isPending}
      onClick={(e) => {
        e.stopPropagation();
        mutation.mutate();
      }}
    >
      {mutation.isPending && <Loader2 className="animate-spin" />}
      Reactivate
    </Button>
  );
}

const DISTRICT_STATUSES: DistrictStatus[] = ['ACTIVE', 'SUSPENDED'];

export default function DistrictsPage() {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const districts = useQuery({
    queryKey: ['districts', status, q],
    queryFn: () => listDistricts({ ...(status ? { status: status as DistrictStatus } : {}), ...(q ? { q } : {}) }),
  });

  const columns: ColumnDef<District>[] = [
    { accessorKey: 'name', header: 'Name' },
    {
      accessorKey: 'description',
      header: 'Description',
      cell: ({ row }) => row.original.description ?? '—',
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'ACTIVE' ? 'secondary' : 'destructive'}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <EditDistrictDialog district={row.original} />
          {row.original.status === 'ACTIVE' ? (
            <SuspendDistrictDialog district={row.original} />
          ) : (
            <ReactivateButton district={row.original} />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Districts" description="Group stops into districts for network planning." action={<CreateDistrictDialog />} />

      <div className="flex flex-wrap gap-3">
        <div className="w-64 space-y-1.5">
          <Label htmlFor="q">Search</Label>
          <Input id="q" placeholder="Search name or description…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="w-48 space-y-1.5">
          <Label>Status</Label>
          <Select value={status || 'all'} onValueChange={(v) => setStatus(v === 'all' ? '' : (v ?? ''))}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {DISTRICT_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={districts.data ?? []}
        isLoading={districts.isLoading}
        emptyMessage="No districts yet."
        onRowClick={(d) => router.push(`/districts/${d.id}`)}
      />
    </div>
  );
}
