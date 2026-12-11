'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { listAuditLog, type AuditLogEntry } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

const columns: ColumnDef<AuditLogEntry>[] = [
  { accessorKey: 'eventType', header: 'Event type' },
  { accessorKey: 'producer', header: 'Producer' },
  { accessorKey: 'aggregateId', header: 'Aggregate ID' },
  {
    accessorKey: 'occurredAt',
    header: 'Occurred at',
    cell: ({ row }) => new Date(row.original.occurredAt).toLocaleString(),
  },
];

const emptyFilters = { eventType: '', producer: '', aggregateId: '', from: '', to: '' };

export default function CompliancePage() {
  const [filters, setFilters] = useState(emptyFilters);
  const appliedFilters = {
    eventType: filters.eventType || undefined,
    producer: filters.producer || undefined,
    aggregateId: filters.aggregateId || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
  };
  const log = useQuery({
    queryKey: ['audit-log', appliedFilters],
    queryFn: () => listAuditLog(appliedFilters),
  });
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="An immutable record of every domain event the platform has emitted." />

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="filter-eventType">Event type</Label>
          <Input
            id="filter-eventType"
            placeholder="ticket.issued"
            value={filters.eventType}
            onChange={(e) => setFilters((f) => ({ ...f, eventType: e.target.value }))}
            className="w-44"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-producer">Producer</Label>
          <Input
            id="filter-producer"
            placeholder="booking-service"
            value={filters.producer}
            onChange={(e) => setFilters((f) => ({ ...f, producer: e.target.value }))}
            className="w-44"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-aggregateId">Aggregate ID</Label>
          <Input
            id="filter-aggregateId"
            value={filters.aggregateId}
            onChange={(e) => setFilters((f) => ({ ...f, aggregateId: e.target.value }))}
            className="w-56"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-from">From</Label>
          <Input
            id="filter-from"
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-to">To</Label>
          <Input id="filter-to" type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(emptyFilters)}>
            Clear filters
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={log.data ?? []}
        isLoading={log.isLoading}
        emptyMessage="No events match these filters."
        onRowClick={setSelected}
      />
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selected?.eventType}</DialogTitle>
          </DialogHeader>
          {selected && (
            <pre className="max-h-[60vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-xs">
              {JSON.stringify(selected.payload, null, 2)}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
