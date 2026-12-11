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
import { Bus, CalendarClock, CreditCard, Receipt, Route, Ticket, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getRevenueReport,
  listBookings,
  listFinanceBookings,
  listSupportTickets,
  listTrips,
  listUpcomingDepartures,
  listVehicles,
  type Booking,
  type FinanceBookingRow,
} from '@/lib/api';

const TRIP_STATUSES = ['SCHEDULED', 'BOARDING', 'DEPARTED', 'COMPLETED', 'CANCELLED'] as const;
const STATUS_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const PAGE_LIMIT = 100;
const MAX_PAGES = 5;
const MAX_BUCKET_DAYS = 185;

const bookingStatusTone: Record<Booking['status'], 'default' | 'secondary' | 'destructive'> = {
  CONFIRMED: 'default',
  PENDING: 'secondary',
  CANCELLED: 'destructive',
};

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

/** There's no analytics endpoint for a daily revenue series, so this pages through the
 * date-ranged finance/bookings list client-side (capped well above typical demo/tenant scale)
 * and buckets CONFIRMED bookings by day below. */
async function fetchAllFinanceBookings(dateFrom: string, dateTo: string): Promise<FinanceBookingRow[]> {
  const items: FinanceBookingRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await listFinanceBookings({ dateFrom, dateTo, page, limit: PAGE_LIMIT });
    items.push(...result.items);
    if (result.items.length < PAGE_LIMIT || items.length >= result.meta.total) break;
  }
  return items;
}

function bucketRevenueByDay(items: FinanceBookingRow[], fromIso: string, toIso: string) {
  const buckets = new Map<string, number>();
  const start = new Date(fromIso);
  const end = new Date(toIso);
  for (let d = new Date(start), i = 0; d <= end && i < MAX_BUCKET_DAYS; d.setUTCDate(d.getUTCDate() + 1), i++) {
    buckets.set(d.toISOString().slice(0, 10), 0);
  }
  for (const b of items) {
    if (b.status !== 'CONFIRMED') continue;
    const key = b.createdAt.slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + b.totalAmountCents);
  }
  return Array.from(buckets.entries()).map(([date, revenueCents]) => ({ date, revenueCents }));
}

function RevenueTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length || typeof label !== 'string') return null;
  const raw = payload[0]?.value;
  const value = typeof raw === 'number' ? raw : Number(raw) || 0;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-popover-foreground">
        {new Date(label).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
      </p>
      <p className="text-muted-foreground">{money(value)}</p>
    </div>
  );
}

function CountTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as { status: string; count: number } | undefined;
  if (!row) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-popover-foreground">{row.status}</p>
      <p className="text-muted-foreground">{row.count} trips</p>
    </div>
  );
}

function RevenueOverTimeChart({ data }: { data: { date: string; revenueCents: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="tenantRevenueFill" x1="0" y1="0" x2="0" y2="1">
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
        <Tooltip content={RevenueTooltip} />
        <Area type="monotone" dataKey="revenueCents" stroke="var(--chart-1)" strokeWidth={2} fill="url(#tenantRevenueFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function TripsByStatusChart({ data }: { data: { status: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="status" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} width={32} />
        <Tooltip content={CountTooltip} cursor={{ fill: 'var(--muted)' }} />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={48}>
          {data.map((entry, i) => (
            <Cell key={entry.status} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />
          ))}
          <LabelList dataKey="count" position="top" style={{ fill: 'var(--foreground)', fontSize: 11 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function DashboardHome() {
  const { user } = useAuth();

  const [rangeFrom, setRangeFrom] = useState(() => daysAgoDateInput(30));
  const [rangeTo, setRangeTo] = useState(() => todayDateInput());
  const fromIso = useMemo(() => startOfDayIso(rangeFrom), [rangeFrom]);
  const toIso = useMemo(() => endOfDayIso(rangeTo), [rangeTo]);

  const trips = useQuery({ queryKey: ['trips'], queryFn: () => listTrips() });
  const tripsInRange = useQuery({
    queryKey: ['trips-range', fromIso, toIso],
    queryFn: () => listTrips({ from: fromIso, to: toIso }),
  });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles });
  const tickets = useQuery({ queryKey: ['support-tickets'], queryFn: listSupportTickets });
  const bookings = useQuery({ queryKey: ['bookings'], queryFn: () => listBookings() });
  const upcomingDepartures = useQuery({
    queryKey: ['upcoming-departures', 240],
    queryFn: () => listUpcomingDepartures(240),
  });

  const revenue = useQuery({
    queryKey: ['revenue-report', fromIso, toIso],
    queryFn: () => getRevenueReport(fromIso, toIso),
  });
  const financeBookingsRange = useQuery({
    queryKey: ['finance-bookings-range', fromIso, toIso],
    queryFn: () => fetchAllFinanceBookings(fromIso, toIso),
  });

  const upcomingTrips = trips.data?.filter((t) => t.status === 'SCHEDULED' || t.status === 'BOARDING').length ?? 0;
  const activeTrips = trips.data?.filter((t) => t.status === 'SCHEDULED' || t.status === 'BOARDING' || t.status === 'DEPARTED').length ?? 0;
  const activeVehicles = vehicles.data?.filter((v) => v.status === 'ACTIVE').length ?? 0;
  const openTickets = tickets.data?.filter((t) => t.status !== 'CLOSED' && t.status !== 'RESOLVED').length ?? 0;
  const totalBookingsInRange = financeBookingsRange.data?.length ?? 0;

  const stats = [
    { label: 'Total bookings (range)', value: totalBookingsInRange, icon: Receipt },
    { label: 'Revenue (range)', value: money(revenue.data?.totalCents ?? 0), icon: CreditCard },
    { label: 'Active trips', value: activeTrips, icon: Bus },
    { label: 'Upcoming departures (4h)', value: upcomingDepartures.data?.length ?? 0, icon: CalendarClock },
    { label: 'Upcoming trips', value: upcomingTrips, icon: Route },
    { label: 'Open support tickets', value: openTickets, icon: Ticket },
  ];

  const tripsByStatus = TRIP_STATUSES.map((status) => ({
    status,
    count: tripsInRange.data?.filter((t) => t.status === status).length ?? 0,
  }));

  const revenueByDay = useMemo(
    () => bucketRevenueByDay(financeBookingsRange.data ?? [], fromIso, toIso),
    [financeBookingsRange.data, fromIso, toIso],
  );

  const recentBookings = (bookings.data ?? [])
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${user?.fullName ?? ''}`} description="Here's what's happening across your operation." />

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">{stat.label}</CardTitle>
              <stat.icon className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-xl font-semibold">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="tenant-range-from">From</Label>
            <Input id="tenant-range-from" type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} max={rangeTo} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tenant-range-to">To</Label>
            <Input id="tenant-range-to" type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} min={rangeFrom} max={todayDateInput()} />
          </div>
          <p className="pb-1.5 text-xs text-muted-foreground">Drives the revenue and trip charts below.</p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="size-4" />
              Revenue over time
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {revenue.isLoading || financeBookingsRange.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
              <>
                <div>
                  <p className="text-2xl font-semibold">{money(revenue.data?.totalCents ?? 0)}</p>
                  <p className="text-xs text-muted-foreground">{revenue.data?.transactionCount ?? 0} transactions in range</p>
                </div>
                <RevenueOverTimeChart data={revenueByDay} />
                {revenue.data && Object.keys(revenue.data.byMethod).length > 0 && (
                  <div className="space-y-1 border-t border-border pt-3">
                    {Object.entries(revenue.data.byMethod).map(([method, cents]) => (
                      <div key={method} className="flex justify-between text-sm">
                        <span className="text-muted-foreground">{method}</span>
                        <span>{money(cents)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trips by status (range)</CardTitle>
          </CardHeader>
          <CardContent>
            {tripsInRange.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : <TripsByStatusChart data={tripsByStatus} />}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent bookings</CardTitle>
        </CardHeader>
        <CardContent>
          {recentBookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bookings yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {recentBookings.map((b) => (
                <div key={b.id} className="flex items-center justify-between py-2.5 text-sm first:pt-0 last:pb-0">
                  <div>
                    <p className="font-medium">{b.passengerName}</p>
                    <p className="text-xs text-muted-foreground">PNR {b.pnr}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>{money(b.totalAmountCents, b.currency)}</span>
                    <Badge variant={bookingStatusTone[b.status]}>{b.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4" />
            Quick start
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Use the sidebar to manage your network, fleet, trips, pricing, and more.
        </CardContent>
      </Card>
    </div>
  );
}
