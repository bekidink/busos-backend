'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { createTenantInvoice, listTenantInvoices, type TenantInvoice } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const invoiceSchema = z
  .object({
    periodStart: z.string().min(1, 'Required'),
    periodEnd: z.string().min(1, 'Required'),
    amount: z.coerce.number().min(0),
  })
  .refine((v) => v.periodEnd >= v.periodStart, { message: 'End must be on or after start', path: ['periodEnd'] });
type InvoiceForm = z.infer<typeof invoiceSchema>;

function money(cents: number) {
  return (cents / 100).toFixed(2);
}

function firstOfMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}
function lastOfMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function statusTone(status: string): 'default' | 'secondary' | 'destructive' {
  const s = status.toUpperCase();
  if (s === 'PAID') return 'default';
  if (s === 'OVERDUE' || s === 'FAILED') return 'destructive';
  return 'secondary';
}

const columns: ColumnDef<TenantInvoice>[] = [
  {
    id: 'period',
    header: 'Period',
    cell: ({ row }) => `${new Date(row.original.periodStart).toLocaleDateString()} – ${new Date(row.original.periodEnd).toLocaleDateString()}`,
  },
  { accessorKey: 'amountCents', header: 'Amount', cell: ({ row }) => money(row.original.amountCents) },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant={statusTone(row.original.status)}>{row.original.status}</Badge>,
  },
];

function CreateInvoiceDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof invoiceSchema>, unknown, InvoiceForm>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: { periodStart: firstOfMonth(), periodEnd: lastOfMonth(), amount: 5000 },
  });

  const mutation = useMutation({
    mutationFn: (values: InvoiceForm) =>
      createTenantInvoice({
        periodStart: new Date(values.periodStart).toISOString(),
        periodEnd: new Date(values.periodEnd).toISOString(),
        amountCents: Math.round(values.amount * 100),
      }),
    onSuccess: () => {
      toast.success('Invoice created');
      queryClient.invalidateQueries({ queryKey: ['tenant-invoices'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not create invoice'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Create invoice</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create invoice</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="periodStart">Period start</Label>
              <Input id="periodStart" type="date" {...form.register('periodStart')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="periodEnd">Period end</Label>
              <Input id="periodEnd" type="date" {...form.register('periodEnd')} />
              {form.formState.errors.periodEnd && (
                <p className="text-xs text-destructive">{form.formState.errors.periodEnd.message}</p>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="amount">Amount</Label>
            <Input id="amount" type="number" step="0.01" min={0} {...form.register('amount')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Create invoice
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function BillingPage() {
  const invoices = useQuery({ queryKey: ['tenant-invoices'], queryFn: listTenantInvoices });

  return (
    <div className="space-y-6">
      <PageHeader title="Platform billing" description="Invoices issued to your operator account." action={<CreateInvoiceDialog />} />
      <DataTable columns={columns} data={invoices.data ?? []} isLoading={invoices.isLoading} emptyMessage="No invoices yet." />
    </div>
  );
}
