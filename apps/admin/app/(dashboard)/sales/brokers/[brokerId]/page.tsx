'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  getBrokerCommissionSummary,
  getBrokerLedger,
  listBranches,
  listBrokerCommissions,
  listBrokers,
  markBrokerCommissionPaid,
  recordBrokerCommission,
  updateBroker,
  type BrokerCommissionEntry,
  type CommissionStatus,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function money(cents: number) {
  return (cents / 100).toFixed(2);
}

const NO_BRANCH = '__none__';

const brokerSchema = z.object({
  name: z.string().min(2, 'Required'),
  phone: z.string().optional(),
  commissionPercent: z.coerce.number().min(0).max(100),
  branchId: z.string().optional(),
});
type BrokerForm = z.infer<typeof brokerSchema>;

const recordCommissionSchema = z
  .object({
    bookingId: z.string().min(1, 'Required'),
    amountMode: z.enum(['sale', 'flat']),
    saleAmount: z.coerce.number().min(0).optional(),
    flatAmount: z.coerce.number().min(0).optional(),
  })
  .refine((v) => (v.amountMode === 'sale' ? v.saleAmount !== undefined : v.flatAmount !== undefined), {
    message: 'Enter an amount',
    path: ['saleAmount'],
  });
type RecordCommissionForm = z.infer<typeof recordCommissionSchema>;

const commissionStatusTone: Record<CommissionStatus, 'default' | 'secondary'> = {
  PENDING: 'secondary',
  PAID: 'default',
};

function EditBrokerCard({ broker }: { broker: NonNullable<ReturnType<typeof useBroker>['data']> }) {
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof brokerSchema>, unknown, BrokerForm>({
    resolver: zodResolver(brokerSchema),
    defaultValues: {
      name: broker.name,
      phone: broker.phone ?? '',
      commissionPercent: broker.commissionBps / 100,
      branchId: broker.branchId ?? undefined,
    },
  });
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });

  const mutation = useMutation({
    mutationFn: (values: BrokerForm) =>
      updateBroker(broker.id, {
        name: values.name,
        phone: values.phone || undefined,
        commissionBps: Math.round(values.commissionPercent * 100),
        branchId: values.branchId,
      }),
    onSuccess: () => {
      toast.success('Broker updated');
      queryClient.invalidateQueries({ queryKey: ['brokers'] });
    },
    onError: () => toast.error('Could not update broker'),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="broker-name">Broker name</Label>
            <Input id="broker-name" {...form.register('name')} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-phone">Phone (optional)</Label>
            <Input id="broker-phone" {...form.register('phone')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-commission">Commission (%)</Label>
            <Input id="broker-commission" type="number" min={0} max={100} step="0.1" {...form.register('commissionPercent')} />
          </div>
          <div className="space-y-1.5">
            <Label>Branch (optional)</Label>
            <Select
              value={form.watch('branchId') ?? NO_BRANCH}
              onValueChange={(v) => form.setValue('branchId', !v || v === NO_BRANCH ? undefined : v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_BRANCH}>No branch</SelectItem>
                {branches.data?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save changes
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function LedgerCard({ brokerId }: { brokerId: string }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const ledger = useQuery({
    queryKey: ['broker-ledger', brokerId, from, to],
    queryFn: () => getBrokerLedger(brokerId, { from: from || undefined, to: to || undefined }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Ledger</CardTitle>
        <CardDescription>Sales and commission owed over a date range.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="ledger-from">From</Label>
            <Input id="ledger-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ledger-to">To</Label>
            <Input id="ledger-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        {ledger.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : ledger.data ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Bookings</p>
              <p className="text-lg font-semibold">{ledger.data.bookingCount}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Total sales</p>
              <p className="text-lg font-semibold">{money(ledger.data.totalSalesCents)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Commission owed</p>
              <p className="text-lg font-semibold">{money(ledger.data.commissionCents)}</p>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function RecordCommissionFormSection({ brokerId, onRecorded }: { brokerId: string; onRecorded: () => void }) {
  const form = useForm<z.input<typeof recordCommissionSchema>, unknown, RecordCommissionForm>({
    resolver: zodResolver(recordCommissionSchema),
    defaultValues: { bookingId: '', amountMode: 'sale', saleAmount: undefined, flatAmount: undefined },
  });

  const mutation = useMutation({
    mutationFn: (values: RecordCommissionForm) =>
      recordBrokerCommission(brokerId, {
        bookingId: values.bookingId,
        saleAmountCents: values.amountMode === 'sale' && values.saleAmount !== undefined ? Math.round(values.saleAmount * 100) : undefined,
        amountCents: values.amountMode === 'flat' && values.flatAmount !== undefined ? Math.round(values.flatAmount * 100) : undefined,
      }),
    onSuccess: () => {
      toast.success('Commission recorded');
      form.reset({ bookingId: '', amountMode: form.getValues('amountMode'), saleAmount: undefined, flatAmount: undefined });
      onRecorded();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not record commission'),
  });

  const mode = form.watch('amountMode');

  return (
    <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">Record a commission accrual</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="commission-booking">Booking ID</Label>
          <Input id="commission-booking" {...form.register('bookingId')} />
          {form.formState.errors.bookingId && <p className="text-xs text-destructive">{form.formState.errors.bookingId.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label>Amount basis</Label>
          <Select value={mode} onValueChange={(v) => v && form.setValue('amountMode', v as RecordCommissionForm['amountMode'])}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sale">% of sale amount</SelectItem>
              <SelectItem value="flat">Flat amount</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {mode === 'sale' ? (
        <div className="space-y-1.5">
          <Label htmlFor="commission-sale-amount">Sale amount (commission computed from the broker&apos;s current rate)</Label>
          <Input id="commission-sale-amount" type="number" min={0} step="0.01" {...form.register('saleAmount')} />
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="commission-flat-amount">Flat commission amount</Label>
          <Input id="commission-flat-amount" type="number" min={0} step="0.01" {...form.register('flatAmount')} />
        </div>
      )}
      {form.formState.errors.saleAmount && <p className="text-xs text-destructive">{form.formState.errors.saleAmount.message}</p>}
      <Button type="submit" size="sm" disabled={mutation.isPending}>
        {mutation.isPending && <Loader2 className="animate-spin" />}
        Record commission
      </Button>
    </form>
  );
}

function CommissionsCard({ brokerId }: { brokerId: string }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<CommissionStatus | undefined>(undefined);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const summary = useQuery({
    queryKey: ['broker-commission-summary', brokerId],
    queryFn: () => getBrokerCommissionSummary(brokerId),
  });
  const entries = useQuery({
    queryKey: ['broker-commissions', brokerId, status, dateFrom, dateTo],
    queryFn: () =>
      listBrokerCommissions(brokerId, {
        status,
        dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
        dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
      }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['broker-commission-summary', brokerId] });
    queryClient.invalidateQueries({ queryKey: ['broker-commissions', brokerId] });
  };

  const markPaidMutation = useMutation({
    mutationFn: (entryId: string) => markBrokerCommissionPaid(brokerId, entryId),
    onSuccess: () => {
      toast.success('Commission marked paid');
      invalidate();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not mark commission paid'),
  });

  const columns: ColumnDef<BrokerCommissionEntry>[] = [
    { accessorKey: 'bookingId', header: 'Booking' },
    { id: 'sale', header: 'Sale amount', cell: ({ row }) => (row.original.saleAmountCents != null ? money(row.original.saleAmountCents) : '—') },
    { id: 'amount', header: 'Commission', cell: ({ row }) => money(row.original.amountCents) },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={commissionStatusTone[row.original.status]}>{row.original.status}</Badge>,
    },
    { accessorKey: 'createdAt', header: 'Recorded', cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString() },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.status === 'PENDING' ? (
          <Button size="sm" variant="outline" disabled={markPaidMutation.isPending} onClick={() => markPaidMutation.mutate(row.original.id)}>
            Mark paid
          </Button>
        ) : (
          row.original.paidAt && <span className="text-xs text-muted-foreground">{new Date(row.original.paidAt).toLocaleDateString()}</span>
        ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Commissions</CardTitle>
        <CardDescription>Accrued commission entries and payout status.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary.data && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Pending</p>
              <p className="text-lg font-semibold">{money(summary.data.pendingCents)}</p>
              <p className="text-xs text-muted-foreground">{summary.data.pendingCount} entries</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Paid</p>
              <p className="text-lg font-semibold">{money(summary.data.paidCents)}</p>
              <p className="text-xs text-muted-foreground">{summary.data.paidCount} entries</p>
            </div>
          </div>
        )}

        <RecordCommissionFormSection brokerId={brokerId} onRecorded={invalidate} />

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status ?? '__all__'} onValueChange={(v) => setStatus(!v || v === '__all__' ? undefined : (v as CommissionStatus))}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="PAID">Paid</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="commission-from">From</Label>
            <Input id="commission-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="commission-to">To</Label>
            <Input id="commission-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
        </div>

        <DataTable columns={columns} data={entries.data ?? []} isLoading={entries.isLoading} emptyMessage="No commission entries yet." />
      </CardContent>
    </Card>
  );
}

// No single-broker GET endpoint exists server-side - brokers are only ever listed, so the
// detail page finds "its" broker from the same list the table page already fetches (cached by
// react-query under the same key, so this is effectively free on back-navigation).
function useBroker(brokerId: string) {
  const brokers = useQuery({ queryKey: ['brokers', undefined], queryFn: () => listBrokers() });
  return { ...brokers, data: brokers.data?.find((b) => b.id === brokerId) };
}

export default function BrokerDetailPage({ params }: { params: Promise<{ brokerId: string }> }) {
  const { brokerId } = use(params);
  const broker = useBroker(brokerId);

  if (broker.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!broker.data) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" render={<Link href="/sales" />}>
          <ArrowLeft />
          Back to sales
        </Button>
        <p className="text-sm text-muted-foreground">This broker could not be found.</p>
      </div>
    );
  }

  const b = broker.data;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" className="-ml-2.5" render={<Link href="/sales" />}>
          <ArrowLeft />
          Back to sales
        </Button>
        <PageHeader
          title={b.name}
          description={b.phone ?? undefined}
          action={<Badge variant={b.active ? 'default' : 'secondary'}>{b.active ? 'Active' : 'Inactive'}</Badge>}
        />
      </div>

      <EditBrokerCard broker={b} />
      <LedgerCard brokerId={brokerId} />
      <CommissionsCard brokerId={brokerId} />
    </div>
  );
}
