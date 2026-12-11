'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Receipt, ShieldAlert, Wallet } from 'lucide-react';
import { listAllTenants, listPlatformTransactions, type PlatformTransaction } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const STATUSES = ['PENDING', 'CAPTURED', 'FAILED', 'REFUNDED'] as const;
const METHODS = ['CASH', 'TELEBIRR', 'CARD'] as const;
const PAGE_SIZE = 20;

function money(cents: number, currency = 'ETB') {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

function statusTone(status: string): 'default' | 'secondary' | 'destructive' {
  if (status === 'CAPTURED') return 'default';
  if (status === 'FAILED' || status === 'REFUNDED') return 'destructive';
  return 'secondary';
}

export default function PlatformTransactionsPage() {
  const { user } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('');
  const [status, setStatus] = useState('ALL');
  const [method, setMethod] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants, enabled: !!user?.isSuperAdmin });
  const tenantById = new Map((tenants.data ?? []).map((t) => [t.id, t]));

  const transactions = useQuery({
    queryKey: ['platform-transactions', tenantSlug, status, method, dateFrom, dateTo, page],
    queryFn: () =>
      listPlatformTransactions({
        tenantSlug: tenantSlug || undefined,
        status: status === 'ALL' ? undefined : status,
        method: method === 'ALL' ? undefined : method,
        dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
        dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
        page,
        limit: PAGE_SIZE,
      }),
    enabled: !!user?.isSuperAdmin,
  });

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Platform transactions are restricted to BusOS super-admins.</p>
      </div>
    );
  }

  const columns: ColumnDef<PlatformTransaction>[] = [
    {
      id: 'tenant',
      header: 'Tenant',
      cell: ({ row }) => tenantById.get(row.original.tenantId)?.name ?? row.original.tenantId.slice(0, 8),
    },
    {
      id: 'booking',
      header: 'Booking',
      cell: ({ row }) => <span title={row.original.bookingId}>{row.original.bookingId.slice(0, 8)}…</span>,
    },
    { accessorKey: 'amountCents', header: 'Amount', cell: ({ row }) => money(row.original.amountCents) },
    { accessorKey: 'method', header: 'Method' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={statusTone(row.original.status)}>{row.original.status}</Badge>,
    },
    { accessorKey: 'reference', header: 'Reference', cell: ({ row }) => row.original.reference ?? '—' },
    { accessorKey: 'createdAt', header: 'Created', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
  ];

  const meta = transactions.data?.meta;
  const summary = transactions.data?.summary;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Transactions" description="Cross-tenant payment transactions across every BusOS operator." />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <Receipt className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Transactions (filtered)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{summary?.count ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <Wallet className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Total amount</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{money(summary?.totalAmountCents ?? 0)}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="tenantSlug">Tenant slug</Label>
          <Input
            id="tenantSlug"
            placeholder="e.g. smoke-rest-co"
            value={tenantSlug}
            onChange={(e) => {
              setTenantSlug(e.target.value);
              setPage(1);
            }}
            className="w-56"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Method</Label>
          <Select
            value={method}
            onValueChange={(v) => {
              setMethod(v ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All methods</SelectItem>
              {METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dateFrom">From</Label>
          <Input
            id="dateFrom"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dateTo">To</Label>
          <Input
            id="dateTo"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={transactions.data?.items ?? []}
        isLoading={transactions.isLoading}
        emptyMessage="No transactions match these filters."
      />

      {meta && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {meta.page} of {totalPages} · {meta.total} total
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft /> Prev
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
