'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Download, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getRevenueReport, listAgents, listBrokers, listTrips, type Agent, type Broker, type Trip } from '@/lib/api';

function money(cents: number, currency = 'ETB') {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

/** No backend export endpoint for any of this - every report here is generated
 * client-side from data already fetched for display, and downloaded as a CSV
 * via a Blob + temporary anchor (standard browser download pattern). */
function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function RevenueReportTab() {
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const revenue = useQuery({
    queryKey: ['revenue-report', from, to],
    queryFn: () => getRevenueReport(new Date(from).toISOString(), new Date(to).toISOString()),
  });

  function exportCsv() {
    if (!revenue.data) return;
    const rows: (string | number)[][] = [
      ['Total', money(revenue.data.totalCents), ''],
      ['Transaction count', revenue.data.transactionCount, ''],
      ...Object.entries(revenue.data.byMethod).map(([method, cents]) => ['By method', method, money(cents)]),
      ...Object.entries(revenue.data.byBranch).map(([branch, cents]) => ['By branch', branch, money(cents)]),
    ];
    downloadCsv(`revenue-${from}-to-${to}.csv`, ['Breakdown', 'Key', 'Value'], rows);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="rep-from">From</Label>
          <Input id="rep-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rep-to">To</Label>
          <Input id="rep-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button variant="outline" disabled={!revenue.data} onClick={exportCsv}>
          <Download />
          Download CSV
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Summary</CardTitle>
        </CardHeader>
        <CardContent>
          {revenue.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : revenue.data ? (
            <div className="space-y-3">
              <div>
                <p className="text-2xl font-semibold">{money(revenue.data.totalCents)}</p>
                <p className="text-xs text-muted-foreground">{revenue.data.transactionCount} transactions</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">By payment method</p>
                  {Object.entries(revenue.data.byMethod).map(([method, cents]) => (
                    <div key={method} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{method}</span>
                      <span>{money(cents)}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">By branch</p>
                  {Object.entries(revenue.data.byBranch).map(([branch, cents]) => (
                    <div key={branch} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{branch}</span>
                      <span>{money(cents)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No data for this range.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const tripColumns: ColumnDef<Trip>[] = [
  { accessorKey: 'departureAtEthiopian', header: 'Departure' },
  {
    accessorKey: 'basePriceCents',
    header: 'Base price',
    cell: ({ row }) => money(row.original.basePriceCents, row.original.currency),
  },
  { accessorKey: 'status', header: 'Status', cell: ({ row }) => <Badge variant="secondary">{row.original.status}</Badge> },
];

function TripsReportTab() {
  const trips = useQuery({ queryKey: ['trips'], queryFn: () => listTrips() });

  function exportCsv() {
    const rows = (trips.data ?? []).map((t) => [t.departureAtEthiopian, t.status, money(t.basePriceCents, t.currency), t.id]);
    downloadCsv('trips.csv', ['Departure', 'Status', 'Base price', 'Trip ID'], rows);
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" disabled={!trips.data?.length} onClick={exportCsv}>
          <Download />
          Download CSV
        </Button>
      </div>
      <DataTable columns={tripColumns} data={trips.data ?? []} isLoading={trips.isLoading} emptyMessage="No trips yet." />
    </div>
  );
}

const brokerColumns: ColumnDef<Broker>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'commissionBps', header: 'Commission', cell: ({ row }) => `${(row.original.commissionBps / 100).toFixed(1)}%` },
  { accessorKey: 'active', header: 'Status', cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge> },
];

const agentColumns: ColumnDef<Agent>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'type', header: 'Type' },
  { accessorKey: 'commissionBps', header: 'Commission', cell: ({ row }) => `${(row.original.commissionBps / 100).toFixed(1)}%` },
  { accessorKey: 'active', header: 'Status', cell: ({ row }) => <Badge variant={row.original.active ? 'default' : 'secondary'}>{row.original.active ? 'Active' : 'Inactive'}</Badge> },
];

function SalesReportTab() {
  const brokers = useQuery({ queryKey: ['brokers'], queryFn: () => listBrokers() });
  const agents = useQuery({ queryKey: ['agents'], queryFn: () => listAgents() });

  function exportCsv() {
    const rows: (string | number)[][] = [
      ...(brokers.data ?? []).map((b) => ['Broker', b.name, `${(b.commissionBps / 100).toFixed(1)}%`, b.active ? 'Active' : 'Inactive']),
      ...(agents.data ?? []).map((a) => ['Agent', a.name, `${(a.commissionBps / 100).toFixed(1)}%`, a.active ? 'Active' : 'Inactive']),
    ];
    downloadCsv('sales-partners.csv', ['Type', 'Name', 'Commission', 'Status'], rows);
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="outline" disabled={!brokers.data?.length && !agents.data?.length} onClick={exportCsv}>
          <Download />
          Download CSV
        </Button>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-muted-foreground">Brokers</h3>
        <DataTable columns={brokerColumns} data={brokers.data ?? []} isLoading={brokers.isLoading} emptyMessage="No brokers yet." />
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-muted-foreground">Agents</h3>
        <DataTable columns={agentColumns} data={agents.data ?? []} isLoading={agents.isLoading} emptyMessage="No agents yet." />
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="Export data for your own records or accounting." />
      <Tabs defaultValue="revenue">
        <TabsList>
          <TabsTrigger value="revenue">Revenue</TabsTrigger>
          <TabsTrigger value="trips">Trips</TabsTrigger>
          <TabsTrigger value="sales">Sales</TabsTrigger>
        </TabsList>
        <TabsContent value="revenue">
          <RevenueReportTab />
        </TabsContent>
        <TabsContent value="trips">
          <TripsReportTab />
        </TabsContent>
        <TabsContent value="sales">
          <SalesReportTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
