'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  cancelBooking,
  closeCashierSession,
  getBookingDetail,
  getFinanceReconciliation,
  getRevenueReport,
  listBranches,
  listCashierSessions,
  listFinanceBookings,
  listFinanceRefunds,
  listRefunds,
  listRoutes,
  manualRefund,
  openCashierSession,
  type CashierSession,
  type FinanceRefundRow,
  type FinanceRefundStatus,
  type RefundBearer,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const openSessionSchema = z.object({
  branchId: z.string().min(1, 'Required'),
  openingFloat: z.coerce.number().min(0),
});
type OpenSessionForm = z.infer<typeof openSessionSchema>;

const closeSessionSchema = z.object({
  closingCash: z.coerce.number().min(0),
});
type CloseSessionForm = z.infer<typeof closeSessionSchema>;

const sessionStatusTone: Record<CashierSession['status'], 'default' | 'secondary'> = {
  OPEN: 'default',
  CLOSED: 'secondary',
};

function money(cents: number) {
  return (cents / 100).toFixed(2);
}

const NO_BRANCH = '__all_branches__';
const NO_ROUTE = '__all_routes__';

function BranchFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  return (
    <Select value={value ?? NO_BRANCH} onValueChange={(v) => onChange(!v || v === NO_BRANCH ? undefined : v)}>
      <SelectTrigger className="w-48">
        <SelectValue placeholder="All branches" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_BRANCH}>All branches</SelectItem>
        {branches.data?.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RouteFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  return (
    <Select value={value ?? NO_ROUTE} onValueChange={(v) => onChange(!v || v === NO_ROUTE ? undefined : v)}>
      <SelectTrigger className="w-48">
        <SelectValue placeholder="All routes" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_ROUTE}>All routes</SelectItem>
        {routes.data?.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const NO_BEARER = '__default__';
const BEARER_OPTIONS: RefundBearer[] = ['CUSTOMER', 'PLATFORM', 'TENANT'];

function BearerSelect({
  value,
  onChange,
  placeholder,
}: {
  value: RefundBearer | undefined;
  onChange: (v: RefundBearer | undefined) => void;
  placeholder: string;
}) {
  return (
    <Select value={value ?? NO_BEARER} onValueChange={(v) => onChange(!v || v === NO_BEARER ? undefined : (v as RefundBearer))}>
      <SelectTrigger className="w-40">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_BEARER}>{placeholder}</SelectItem>
        {BEARER_OPTIONS.map((b) => (
          <SelectItem key={b} value={b}>
            {b}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const bearerTone: Record<RefundBearer, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  CUSTOMER: 'outline',
  PLATFORM: 'destructive',
  TENANT: 'secondary',
};

function CloseSessionDialog({ session }: { session: CashierSession }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof closeSessionSchema>, unknown, CloseSessionForm>({
    resolver: zodResolver(closeSessionSchema),
    defaultValues: { closingCash: session.openingFloatCents / 100 },
  });

  const mutation = useMutation({
    mutationFn: (values: CloseSessionForm) => closeCashierSession(session.id, Math.round(values.closingCash * 100)),
    onSuccess: () => {
      toast.success('Session closed');
      queryClient.invalidateQueries({ queryKey: ['cashier-sessions'] });
      setOpen(false);
    },
    onError: () => toast.error('Could not close session'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline">Close</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close cashier session</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="closingCash">Closing cash</Label>
            <Input id="closingCash" type="number" step="0.01" min={0} {...form.register('closingCash')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Close session
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OpenSessionDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const branches = useQuery({ queryKey: ['branches'], queryFn: listBranches });
  const form = useForm<z.input<typeof openSessionSchema>, unknown, OpenSessionForm>({
    resolver: zodResolver(openSessionSchema),
    defaultValues: { branchId: '', openingFloat: 1000 },
  });

  const mutation = useMutation({
    mutationFn: (values: OpenSessionForm) =>
      openCashierSession({ branchId: values.branchId, openingFloatCents: Math.round(values.openingFloat * 100) }),
    onSuccess: () => {
      toast.success('Session opened');
      queryClient.invalidateQueries({ queryKey: ['cashier-sessions'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not open session - you may already have one open at this branch'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm"><Plus />Open session</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open cashier session</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Branch</Label>
            <Select value={form.watch('branchId')} onValueChange={(v) => form.setValue('branchId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a branch" />
              </SelectTrigger>
              <SelectContent>
                {(branches.data ?? []).map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.branchId && <p className="text-xs text-destructive">{form.formState.errors.branchId.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="openingFloat">Opening float</Label>
            <Input id="openingFloat" type="number" step="0.01" min={0} {...form.register('openingFloat')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Open session
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CashierSessionsTab() {
  const sessions = useQuery({ queryKey: ['cashier-sessions'], queryFn: listCashierSessions });

  const columns: ColumnDef<CashierSession>[] = [
    { accessorKey: 'openedAt', header: 'Opened', cell: ({ row }) => new Date(row.original.openedAt).toLocaleString() },
    { accessorKey: 'openingFloatCents', header: 'Opening float', cell: ({ row }) => money(row.original.openingFloatCents) },
    {
      accessorKey: 'varianceCents',
      header: 'Variance',
      cell: ({ row }) => (row.original.varianceCents !== null ? money(row.original.varianceCents) : '—'),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={sessionStatusTone[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (row.original.status === 'OPEN' ? <CloseSessionDialog session={row.original} /> : null),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <OpenSessionDialog />
      </div>
      <DataTable columns={columns} data={sessions.data ?? []} isLoading={sessions.isLoading} emptyMessage="No cashier sessions yet." />
    </div>
  );
}

function RevenueReportTab() {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [runFrom, setRunFrom] = useState<string | null>(null);
  const [runTo, setRunTo] = useState<string | null>(null);

  const report = useQuery({
    queryKey: ['revenue-report', runFrom, runTo],
    queryFn: () => getRevenueReport(new Date(runFrom!).toISOString(), new Date(runTo!).toISOString()),
    enabled: !!runFrom && !!runTo,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button
          onClick={() => {
            setRunFrom(from);
            setRunTo(to);
          }}
        >
          {report.isFetching && <Loader2 className="animate-spin" />}
          Run report
        </Button>
      </div>

      {report.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">Total revenue</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{money(report.data.totalCents)}</p>
              <p className="text-sm text-muted-foreground">{report.data.transactionCount} transactions</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">By payment method</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {Object.entries(report.data.byMethod).map(([method, cents]) => (
                <div key={method} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{method}</span>
                  <span>{money(cents)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="sm:col-span-2">
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">By branch</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {Object.entries(report.data.byBranch).map(([branch, cents]) => (
                <div key={branch} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{branch}</span>
                  <span>{money(cents)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

const bookingStatusTone: Record<string, 'default' | 'secondary' | 'destructive'> = {
  PENDING: 'secondary',
  CONFIRMED: 'default',
  CANCELLED: 'destructive',
};

/** Common shape both /bookings and /finance/bookings rows satisfy - all the detail dialog and refund section need. */
type BookingSummary = { id: string; pnr: string; passengerName: string; totalAmountCents: number; status: string };

const manualRefundSchema = (maxCents: number) =>
  z.object({
    amount: z.coerce.number().positive('Must be greater than 0').max(maxCents / 100, 'Exceeds the booking total'),
    reason: z.string().optional(),
  });
type ManualRefundForm = { amount: number; reason?: string };

function ManualRefundSection({ booking }: { booking: BookingSummary }) {
  const queryClient = useQueryClient();
  const [bearer, setBearer] = useState<RefundBearer | undefined>(undefined);
  const refunds = useQuery({ queryKey: ['refunds', booking.id], queryFn: () => listRefunds(booking.id) });
  const schema = manualRefundSchema(booking.totalAmountCents);
  const form = useForm<z.input<typeof schema>, unknown, ManualRefundForm>({
    resolver: zodResolver(schema),
    defaultValues: { amount: 0, reason: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: ManualRefundForm) =>
      manualRefund(booking.id, Math.round(values.amount * 100), values.reason || undefined, bearer),
    onSuccess: () => {
      toast.success('Refund issued');
      queryClient.invalidateQueries({ queryKey: ['refunds', booking.id] });
      queryClient.invalidateQueries({ queryKey: ['booking-detail', booking.id] });
      queryClient.invalidateQueries({ queryKey: ['finance-refunds'] });
      form.reset({ amount: 0, reason: '' });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not issue refund'),
  });

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 font-medium text-muted-foreground">Refund history</p>
        {refunds.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : refunds.data?.length ? (
          <div className="space-y-1">
            {refunds.data.map((r, i) => (
              <div key={r.id ?? i} className="flex justify-between">
                <span className="text-muted-foreground">{r.reason || 'Manual refund'}{r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString()}` : ''}</span>
                <span>{money(r.amountCents)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No refunds issued.</p>
        )}
      </div>

      <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="refund-amount">Issue manual refund</Label>
          <Input id="refund-amount" type="number" step="0.01" min={0} placeholder="Amount" {...form.register('amount')} />
          {form.formState.errors.amount && <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>}
        </div>
        <Input placeholder="Reason (optional)" {...form.register('reason')} className="w-48" />
        <div className="space-y-1.5">
          <Label>Bearer</Label>
          <BearerSelect value={bearer} onChange={setBearer} placeholder="Default (platform)" />
        </div>
        <Button type="submit" variant="outline" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="animate-spin" />}
          Refund
        </Button>
      </form>
    </div>
  );
}

function BookingDetailDialog({ booking, onClosed }: { booking: BookingSummary; onClosed: () => void }) {
  const queryClient = useQueryClient();
  const [cancelBearer, setCancelBearer] = useState<RefundBearer | undefined>(undefined);
  const detail = useQuery({ queryKey: ['booking-detail', booking.id], queryFn: () => getBookingDetail(booking.id) });

  const cancelMutation = useMutation({
    mutationFn: () => cancelBooking(booking.id, 'Cancelled by staff via admin', cancelBearer),
    onSuccess: () => {
      toast.success('Booking cancelled and payment refunded');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['finance-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['finance-refunds'] });
      onClosed();
    },
    onError: () => toast.error('Could not cancel this booking'),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClosed()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {booking.pnr} · {booking.passengerName}
          </DialogTitle>
        </DialogHeader>
        {detail.isLoading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : (
          <div className="space-y-4 text-sm">
            <div>
              <p className="mb-1 font-medium text-muted-foreground">Tickets</p>
              {detail.data?.tickets.map((t) => (
                <div key={t.id} className="flex justify-between">
                  <span>Seat {t.seatNumber}</span>
                  <Badge variant="secondary">{t.status}</Badge>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-1 font-medium text-muted-foreground">Payments</p>
              {detail.data?.payments.length ? (
                detail.data.payments.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>{p.method}</span>
                    <span>
                      {money(p.amountCents)} · {p.status}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground">No payments recorded.</p>
              )}
            </div>
            <div className="flex justify-between font-medium">
              <span>Total</span>
              <span>{money(booking.totalAmountCents)}</span>
            </div>
            <ManualRefundSection booking={booking} />
          </div>
        )}
        {booking.status === 'CONFIRMED' && (
          <DialogFooter className="items-end justify-between gap-2">
            <div className="space-y-1.5">
              <Label>Refund bearer on cancel</Label>
              <BearerSelect value={cancelBearer} onChange={setCancelBearer} placeholder="Default (tenant)" />
            </div>
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="destructive" disabled={cancelMutation.isPending}>
                    {cancelMutation.isPending && <Loader2 className="animate-spin" />}
                    Cancel &amp; refund
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Cancel this booking?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This cancels booking {booking.pnr} and automatically refunds any captured payment. This can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep booking</AlertDialogCancel>
                  <AlertDialogAction onClick={() => cancelMutation.mutate()}>Cancel booking and refund payment</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface FinanceBookingFilters {
  branchId?: string;
  routeId?: string;
  dateFrom?: string;
  dateTo?: string;
  name?: string;
}

function FinanceBookingsTab() {
  const [selected, setSelected] = useState<BookingSummary | null>(null);
  const [branchId, setBranchId] = useState<string | undefined>(undefined);
  const [routeId, setRouteId] = useState<string | undefined>(undefined);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [name, setName] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<FinanceBookingFilters>({});
  const limit = 20;

  const bookings = useQuery({
    queryKey: ['finance-bookings', filters, page],
    queryFn: () => listFinanceBookings({ ...filters, page, limit }),
  });

  const applyFilters = () => {
    setPage(1);
    setFilters({
      branchId,
      routeId,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
      name: name || undefined,
    });
  };

  const columns: ColumnDef<NonNullable<typeof bookings.data>['items'][number]>[] = [
    { accessorKey: 'pnr', header: 'PNR' },
    { accessorKey: 'passengerName', header: 'Passenger' },
    { id: 'total', header: 'Total', cell: ({ row }) => money(row.original.totalAmountCents) },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={bookingStatusTone[row.original.status] ?? 'secondary'}>{row.original.status}</Badge>,
    },
    { accessorKey: 'createdAt', header: 'Booked', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
  ];

  const meta = bookings.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <BranchFilter value={branchId} onChange={setBranchId} />
        <RouteFilter value={routeId} onChange={setRouteId} />
        <div className="space-y-1.5">
          <Label htmlFor="booking-from">From</Label>
          <Input id="booking-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="booking-to">To</Label>
          <Input id="booking-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="booking-name">Passenger name</Label>
          <Input id="booking-name" placeholder="Search name" value={name} onChange={(e) => setName(e.target.value)} className="w-48" />
        </div>
        <Button onClick={applyFilters}>
          {bookings.isFetching && <Loader2 className="animate-spin" />}
          Apply filters
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={bookings.data?.items ?? []}
        isLoading={bookings.isLoading}
        emptyMessage="No bookings match these filters."
        onRowClick={setSelected}
      />

      {meta && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {meta.page} of {totalPages} · {meta.total} bookings
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft />
              Prev
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}

      {selected && <BookingDetailDialog booking={selected} onClosed={() => setSelected(null)} />}
    </div>
  );
}

function ReconciliationTab() {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [branchId, setBranchId] = useState<string | undefined>(undefined);
  const [run, setRun] = useState<{ from: string; to: string; branchId?: string } | null>(null);

  const report = useQuery({
    queryKey: ['finance-reconciliation', run],
    queryFn: () =>
      getFinanceReconciliation({
        dateFrom: new Date(run!.from).toISOString(),
        dateTo: new Date(run!.to).toISOString(),
        branchId: run!.branchId,
      }),
    enabled: !!run,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="recon-from">From</Label>
          <Input id="recon-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="recon-to">To</Label>
          <Input id="recon-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <BranchFilter value={branchId} onChange={setBranchId} />
        <Button onClick={() => setRun({ from, to, branchId })}>
          {report.isFetching && <Loader2 className="animate-spin" />}
          Run reconciliation
        </Button>
      </div>

      {report.data && (
        <div className="space-y-4">
          {report.data.hasDiscrepancy && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <AlertTriangle className="size-4 shrink-0" />
              Discrepancy detected: actual captured revenue differs from net expected revenue by {money(Math.abs(report.data.varianceCents))}.
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Expected revenue</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{money(report.data.expectedRevenueCents)}</p>
                <p className="text-sm text-muted-foreground">{report.data.bookingCount} confirmed bookings</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Refunded</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{money(report.data.refundedCents)}</p>
                <p className="text-sm text-muted-foreground">{report.data.refundCount} refunds</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Net expected</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{money(report.data.netExpectedCents)}</p>
              </CardContent>
            </Card>
            <Card className={report.data.hasDiscrepancy ? 'border-destructive/50' : undefined}>
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Actual captured</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{money(report.data.actualCapturedCents)}</p>
                <p className={cn('text-sm', report.data.hasDiscrepancy ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                  Variance: {money(report.data.varianceCents)} ({report.data.paymentCount} payments)
                </p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">Refunds by bearer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {Object.keys(report.data.refundsByBearer).length ? (
                Object.entries(report.data.refundsByBearer).map(([bearer, cents]) => (
                  <div key={bearer} className="flex items-center justify-between text-sm">
                    <Badge variant={bearerTone[bearer as RefundBearer] ?? 'secondary'}>{bearer}</Badge>
                    <span>{money(cents)}</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No refunds in this period.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

const refundStatusTone: Record<FinanceRefundStatus, 'default' | 'secondary'> = {
  COMPLETED: 'default',
  PENDING_MANUAL: 'secondary',
};

function RefundsTab() {
  const [status, setStatus] = useState<FinanceRefundStatus | undefined>(undefined);
  const [branchId, setBranchId] = useState<string | undefined>(undefined);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filters, setFilters] = useState<{ status?: FinanceRefundStatus; branchId?: string; dateFrom?: string; dateTo?: string }>({});

  const refunds = useQuery({
    queryKey: ['finance-refunds', filters],
    queryFn: () => listFinanceRefunds(filters),
  });

  const applyFilters = () =>
    setFilters({
      status,
      branchId,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
    });

  const columns: ColumnDef<FinanceRefundRow>[] = [
    { id: 'pnr', header: 'PNR', cell: ({ row }) => row.original.booking.pnr },
    { id: 'passenger', header: 'Passenger', cell: ({ row }) => row.original.booking.passengerName },
    { id: 'amount', header: 'Amount', cell: ({ row }) => money(row.original.amountCents) },
    { id: 'bearer', header: 'Bearer', cell: ({ row }) => <Badge variant={bearerTone[row.original.bearer]}>{row.original.bearer}</Badge> },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={refundStatusTone[row.original.status]}>{row.original.status}</Badge>,
    },
    { id: 'kind', header: 'Kind', cell: ({ row }) => (row.original.policyDriven ? 'Policy-driven' : 'Manual') },
    { id: 'reason', header: 'Reason', cell: ({ row }) => row.original.reason ?? '—' },
    { accessorKey: 'createdAt', header: 'Date', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status ?? '__all__'}
            onValueChange={(v) => setStatus(!v || v === '__all__' ? undefined : (v as FinanceRefundStatus))}
          >
            <SelectTrigger className="w-44">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All statuses</SelectItem>
              <SelectItem value="COMPLETED">Completed</SelectItem>
              <SelectItem value="PENDING_MANUAL">Pending manual</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <BranchFilter value={branchId} onChange={setBranchId} />
        <div className="space-y-1.5">
          <Label htmlFor="refunds-from">From</Label>
          <Input id="refunds-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="refunds-to">To</Label>
          <Input id="refunds-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <Button onClick={applyFilters}>
          {refunds.isFetching && <Loader2 className="animate-spin" />}
          Apply filters
        </Button>
      </div>

      {refunds.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">Total refunded</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{money(refunds.data.summary.totalAmountCents)}</p>
              <p className="text-sm text-muted-foreground">{refunds.data.summary.count} refunds</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">By bearer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {Object.entries(refunds.data.summary.totalsByBearer).map(([bearer, cents]) => (
                <div key={bearer} className="flex items-center justify-between text-sm">
                  <Badge variant={bearerTone[bearer as RefundBearer] ?? 'secondary'}>{bearer}</Badge>
                  <span>{money(cents)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <DataTable columns={columns} data={refunds.data?.items ?? []} isLoading={refunds.isLoading} emptyMessage="No refunds found." />
    </div>
  );
}

export default function FinancePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Finance" description="Cashier sessions, bookings, reconciliation, refunds and revenue reporting." />

      <Tabs defaultValue="sessions">
        <TabsList>
          <TabsTrigger value="sessions">Cashier sessions</TabsTrigger>
          <TabsTrigger value="bookings">Bookings</TabsTrigger>
          <TabsTrigger value="reconciliation">Reconciliation</TabsTrigger>
          <TabsTrigger value="refunds">Refunds</TabsTrigger>
          <TabsTrigger value="revenue">Revenue report</TabsTrigger>
        </TabsList>
        <TabsContent value="sessions">
          <CashierSessionsTab />
        </TabsContent>
        <TabsContent value="bookings">
          <FinanceBookingsTab />
        </TabsContent>
        <TabsContent value="reconciliation">
          <ReconciliationTab />
        </TabsContent>
        <TabsContent value="refunds">
          <RefundsTab />
        </TabsContent>
        <TabsContent value="revenue">
          <RevenueReportTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
