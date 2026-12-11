'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Bell, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  NOTIFICATION_EVENT_TYPES,
  listNotificationEventTypes,
  listNotifications,
  setNotificationEventTypeEnabled,
  type NotificationEventRow,
  type NotificationEventTypeRow,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const EVENT_LABELS: Record<string, string> = {
  TRIP_DEPARTURE_REMINDER: 'Trip departure reminder',
  TRIP_DELAYED: 'Trip delayed',
  TRIP_CANCELLED: 'Trip cancelled',
  BOOKING_CONFIRMED: 'Booking confirmed',
  REFUND_ISSUED: 'Refund issued',
  SUPPORT_TICKET_UPDATED: 'Support ticket updated',
  EMERGENCY_ALERT: 'Emergency alert',
};

const ALL = '__all__';

function EventTypeRow({ row }: { row: NotificationEventTypeRow }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (enabled: boolean) => setNotificationEventTypeEnabled(row.eventType, enabled),
    onSuccess: (updated) => {
      toast.success(`${EVENT_LABELS[updated.eventType] ?? updated.eventType} ${updated.enabled ? 'enabled' : 'disabled'}`);
      queryClient.invalidateQueries({ queryKey: ['notification-event-types'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update event type'),
  });

  return (
    <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
      <div>
        <p className="text-sm font-medium">{EVENT_LABELS[row.eventType] ?? row.eventType}</p>
        <p className="text-xs text-muted-foreground">{row.eventType}</p>
      </div>
      <Switch checked={row.enabled} disabled={mutation.isPending} onCheckedChange={(checked) => mutation.mutate(checked)} />
    </div>
  );
}

export default function NotificationsPage() {
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const eventTypes = useQuery({ queryKey: ['notification-event-types'], queryFn: listNotificationEventTypes });

  const history = useQuery({
    queryKey: ['notifications', eventType, page],
    queryFn: () => listNotifications({ eventType: eventType || undefined, page, limit: PAGE_SIZE }),
  });

  const columns: ColumnDef<NotificationEventRow>[] = [
    { id: 'eventType', header: 'Event type', cell: ({ row }) => EVENT_LABELS[row.original.eventType] ?? row.original.eventType },
    {
      id: 'payload',
      header: 'Payload',
      cell: ({ row }) => <span className="line-clamp-1 max-w-sm font-mono text-xs">{JSON.stringify(row.original.payload)}</span>,
    },
    {
      id: 'delivered',
      header: 'Delivered',
      cell: ({ row }) => (row.original.deliveredAt ? 'Yes' : 'No (no client connected / disabled)'),
    },
    { accessorKey: 'createdAt', header: 'Occurred at', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Notifications" description="Real-time event types your tenant receives, and a log of recently published events." />

      <Card>
        <CardHeader className="flex-row items-center gap-2 space-y-0">
          <Bell className="size-4 text-muted-foreground" />
          <CardTitle className="text-sm font-medium text-muted-foreground">Event type catalog</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {eventTypes.isLoading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : (
            (eventTypes.data ?? []).map((row) => <EventTypeRow key={row.eventType} row={row} />)
          )}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-end gap-3">
          <div className="space-y-1.5">
            <Label>Event type</Label>
            <Select
              value={eventType || ALL}
              onValueChange={(v) => {
                setEventType(!v || v === ALL ? '' : v);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder="All event types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All event types</SelectItem>
                {NOTIFICATION_EVENT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {EVENT_LABELS[t] ?? t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={history.data?.items ?? []}
          isLoading={history.isLoading}
          emptyMessage="No notification events recorded yet."
        />
      </div>
    </div>
  );
}
