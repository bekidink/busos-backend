'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { AlertTriangle, Building2, LifeBuoy, ShieldAlert, ShieldCheck, Users2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  listAllTenants,
  listEmergencyIncidents,
  listPlatformKycSubmissions,
  listPlatformSupportTickets,
  listPlatformTransactions,
  type PlatformTenant,
  type PlatformTransaction,
} from '@/lib/api';

const statusTone: Record<PlatformTenant['status'], 'default' | 'secondary' | 'destructive'> = {
  ACTIVE: 'default',
  SANDBOX: 'secondary',
  SUSPENDED: 'destructive',
};

const PAGE_LIMIT = 100;
const MAX_PAGES = 5;
const MAX_BUCKET_DAYS = 185;
const TENANT_BAR_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];
const OTHER_BAR_COLOR = 'var(--muted-foreground)';

function money(cents: number, currency = 'ETB') {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

function todayDateInput() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoDateInput(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}
function startOfDayIso(dateInput: string) {
  return new Date(`${dateInput}T00:00:00.000Z`).toISOString();
}
function endOfDayIso(dateInput: string) {
  return new Date(`${dateInput}T23:59:59.999Z`).toISOString();
}

/** No single cross-tenant transactions endpoint caps enough rows in one call for a date range,
 * so this pages through up to MAX_PAGES * PAGE_LIMIT rows client-side - plenty for dashboard-scale
 * aggregation without a dedicated analytics endpoint. */
async function fetchAllPlatformTransactions(dateFrom: string, dateTo: string): Promise<PlatformTransaction[]> {
  const items: PlatformTransaction[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await listPlatformTransactions({ dateFrom, dateTo, page, limit: PAGE_LIMIT });
    items.push(...result.items);
    if (result.items.length < PAGE_LIMIT || items.length >= result.meta.total) break;
  }
  return items;
}

function bucketTransactionsByDay(items: PlatformTransaction[], fromIso: string, toIso: string) {
  const buckets = new Map<string, number>();
  const start = new Date(fromIso);
  const end = new Date(toIso);
  for (let d = new Date(start), i = 0; d <= end && i < MAX_BUCKET_DAYS; d.setUTCDate(d.getUTCDate() + 1), i++) {
    buckets.set(d.toISOString().slice(0, 10), 0);
  }
  for (const t of items) {
    if (t.status !== 'CAPTURED') continue;
    const key = t.createdAt.slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + t.amountCents);
  }
  return Array.from(buckets.entries()).map(([date, amountCents]) => ({ date, amountCents }));
}

function bucketTransactionsByTenant(items: PlatformTransaction[], tenantNameById: Map<string, string>) {
  const sums = new Map<string, number>();
  for (const t of items) {
    if (t.status !== 'CAPTURED') continue;
    sums.set(t.tenantId, (sums.get(t.tenantId) ?? 0) + t.amountCents);
  }
  const rows = Array.from(sums.entries())
    .map(([tenantId, amountCents]) => ({
      tenantId,
      name: tenantNameById.get(tenantId) ?? `${tenantId.slice(0, 8)}…`,
      amountCents,
    }))
    .sort((a, b) => b.amountCents - a.amountCents);

  const TOP_N = 4;
  if (rows.length <= TOP_N + 1) return rows;
  const other = rows.slice(TOP_N).reduce((sum, r) => sum + r.amountCents, 0);
  return [...rows.slice(0, TOP_N), { tenantId: 'OTHER', name: 'Other', amountCents: other }];
}

function TransactionsTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length || typeof label !== 'string') return null;
  const raw = payload[0]?.value;
  const value = typeof raw === 'number' ? raw : Number(raw) || 0;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-popover-foreground">
        {new Date(label).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
      </p>
      <p className="text-muted-foreground">{money(value)} captured</p>
    </div>
  );
}

function TenantTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as { name: string; amountCents: number } | undefined;
  if (!row) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-popover-foreground">{row.name}</p>
      <p className="text-muted-foreground">{money(row.amountCents)} captured</p>
    </div>
  );
}

function TransactionsOverTimeChart({ data }: { data: { date: string; amountCents: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="platformTxnFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          axisLine={{ stroke: 'var(--border)' }}
          tickLine={false}
          minTickGap={24}
        />
        <YAxis
          tickFormatter={(v: number) => `${Math.round(v / 100)}`}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <Tooltip content={TransactionsTooltip} />
        <Area type="monotone" dataKey="amountCents" stroke="var(--chart-1)" strokeWidth={2} fill="url(#platformTxnFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function TenantBreakdownChart({ data }: { data: { tenantId: string; name: string; amountCents: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
        <YAxis
          tickFormatter={(v: number) => `${Math.round(v / 100)}`}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <Tooltip content={TenantTooltip} cursor={{ fill: 'var(--muted)' }} />
        <Bar dataKey="amountCents" radius={[4, 4, 0, 0]} maxBarSize={56}>
          {data.map((entry, i) => (
            <Cell key={entry.tenantId} fill={entry.name === 'Other' ? OTHER_BAR_COLOR : TENANT_BAR_COLORS[i % TENANT_BAR_COLORS.length]} />
          ))}
          <LabelList
            dataKey="amountCents"
            position="top"
            formatter={(v) => (typeof v === 'number' ? money(v) : v)}
            style={{ fill: 'var(--foreground)', fontSize: 11 }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function PlatformDashboardPage() {
  const { user } = useAuth();
  const isSuperAdmin = !!user?.isSuperAdmin;

  const [rangeFrom, setRangeFrom] = useState(() => daysAgoDateInput(30));
  const [rangeTo, setRangeTo] = useState(() => todayDateInput());
  const fromIso = useMemo(() => startOfDayIso(rangeFrom), [rangeFrom]);
  const toIso = useMemo(() => endOfDayIso(rangeTo), [rangeTo]);

  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants, enabled: isSuperAdmin });
  const tenantNameById = useMemo(() => new Map((tenants.data ?? []).map((t) => [t.id, t.name])), [tenants.data]);

  const transactionsRange = useQuery({
    queryKey: ['platform-transactions-range', fromIso, toIso],
    queryFn: () => fetchAllPlatformTransactions(fromIso, toIso),
    enabled: isSuperAdmin,
  });

  const pendingKyc = useQuery({
    queryKey: ['platform-kyc-pending-count'],
    queryFn: () => listPlatformKycSubmissions({ status: 'PENDING', limit: 1 }),
    enabled: isSuperAdmin,
  });

  const openTicketsOpen = useQuery({
    queryKey: ['platform-tickets-count', 'OPEN'],
    queryFn: () => listPlatformSupportTickets({ status: 'OPEN', limit: 1 }),
    enabled: isSuperAdmin,
  });
  const openTicketsInProgress = useQuery({
    queryKey: ['platform-tickets-count', 'IN_PROGRESS'],
    queryFn: () => listPlatformSupportTickets({ status: 'IN_PROGRESS', limit: 1 }),
    enabled: isSuperAdmin,
  });

  const emergencyIncidents = useQuery({
    queryKey: ['platform-emergency-incidents'],
    queryFn: () => listEmergencyIncidents(),
    enabled: isSuperAdmin,
  });

  const byStatus = useMemo(() => {
    const counts: Record<PlatformTenant['status'], number> = { ACTIVE: 0, SANDBOX: 0, SUSPENDED: 0 };
    for (const t of tenants.data ?? []) counts[t.status]++;
    return counts;
  }, [tenants.data]);

  const totalMembers = (tenants.data ?? []).reduce((sum, t) => sum + t._count.memberships, 0);
  const totalBranches = (tenants.data ?? []).reduce((sum, t) => sum + t._count.branches, 0);

  const topTenants = (tenants.data ?? [])
    .slice()
    .sort((a, b) => b._count.memberships - a._count.memberships)
    .slice(0, 8);

  const transactionsByDay = useMemo(
    () => bucketTransactionsByDay(transactionsRange.data ?? [], fromIso, toIso),
    [transactionsRange.data, fromIso, toIso],
  );
  const transactionsByTenant = useMemo(
    () => bucketTransactionsByTenant(transactionsRange.data ?? [], tenantNameById),
    [transactionsRange.data, tenantNameById],
  );

  const pendingKycCount = pendingKyc.data?.meta.total ?? 0;
  const openSupportCount = (openTicketsOpen.data?.meta.total ?? 0) + (openTicketsInProgress.data?.meta.total ?? 0);
  const openIncidentsCount = (emergencyIncidents.data ?? []).filter((i) => i.status !== 'RESOLVED').length;

  if (!user?.isSuperAdmin) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <ShieldAlert className="size-8" />
        <p className="font-medium text-foreground">You don&apos;t have access to this page</p>
        <p className="text-sm">Platform management is restricted to BusOS super-admins.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Platform dashboard" description="A cross-tenant overview of every operator on BusOS." />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total tenants</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{tenants.data?.length ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Active</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{byStatus.ACTIVE}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Sandbox</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{byStatus.SANDBOX}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Suspended</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{byStatus.SUSPENDED}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <Users2 className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Staff across all tenants</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{totalMembers}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <Building2 className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Branches across all tenants</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{totalBranches}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <ShieldCheck className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Pending KYC reviews</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{pendingKycCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <LifeBuoy className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Open support tickets</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{openSupportCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader className="flex-row items-center gap-2 space-y-0">
            <AlertTriangle className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium text-muted-foreground">Open emergency incidents</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{openIncidentsCount}</p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardContent className="flex flex-wrap items-end gap-3 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="platform-range-from">From</Label>
              <Input id="platform-range-from" type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} max={rangeTo} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="platform-range-to">To</Label>
              <Input id="platform-range-to" type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} min={rangeFrom} max={todayDateInput()} />
            </div>
            <p className="pb-1.5 text-xs text-muted-foreground">Drives the charts below (transaction createdAt).</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Transactions captured over time</CardTitle>
          </CardHeader>
          <CardContent>
            {transactionsRange.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
              <TransactionsOverTimeChart data={transactionsByDay} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Captured amount by tenant</CardTitle>
          </CardHeader>
          <CardContent>
            {transactionsRange.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : transactionsByTenant.length === 0 ? (
              <p className="text-sm text-muted-foreground">No captured transactions in this range.</p>
            ) : (
              <TenantBreakdownChart data={transactionsByTenant} />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Largest tenants</CardTitle>
        </CardHeader>
        <CardContent>
          {topTenants.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tenants yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {topTenants.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2.5 text-sm first:pt-0 last:pb-0">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="text-xs text-muted-foreground">@{t.slug}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-muted-foreground">
                      {t._count.memberships} staff · {t._count.branches} branches
                    </span>
                    <Badge variant={statusTone[t.status]}>{t.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
