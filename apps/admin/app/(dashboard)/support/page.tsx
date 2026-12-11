'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { addTicketMessage, ApiError, getSupportTicketDetail, listSupportTickets, updateTicketStatus, type SupportTicket } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function priorityTone(priority: string): 'default' | 'secondary' | 'destructive' {
  const p = priority.toUpperCase();
  if (p === 'HIGH' || p === 'URGENT') return 'destructive';
  if (p === 'LOW') return 'secondary';
  return 'default';
}

function TicketStatusSelect({ ticket, onStatusChanged }: { ticket: { id: string; status: string }; onStatusChanged?: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (status: string) => updateTicketStatus(ticket.id, status),
    onSuccess: () => {
      toast.success('Ticket status updated');
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      onStatusChanged?.();
    },
    onError: () => toast.error('Could not update ticket status'),
  });

  return (
    <Select value={ticket.status} onValueChange={(v) => v && mutation.mutate(v)} disabled={mutation.isPending}>
      <SelectTrigger size="sm" className="w-36" onClick={(e) => e.stopPropagation()}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {s}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Full ticket detail - description and the message thread, which the list view has no room
 * for. Mirrors the platform-admin support ticket dialog (same underlying `/tickets/:id`
 * endpoints), minus cross-tenant reassignment which doesn't apply to a tenant's own staff view. */
function TicketDetailDialog({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');

  const ticket = useQuery({ queryKey: ['support-ticket', ticketId], queryFn: () => getSupportTicketDetail(ticketId) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['support-ticket', ticketId] });
    queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
  };

  const messageMutation = useMutation({
    mutationFn: (body: string) => addTicketMessage(ticketId, body),
    onSuccess: () => {
      setMessage('');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not post message')),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{ticket.data?.subject ?? 'Ticket'}</DialogTitle>
        </DialogHeader>

        {ticket.isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : ticket.data ? (
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">{ticket.data.description}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={priorityTone(ticket.data.priority)}>{ticket.data.priority}</Badge>
              <Badge variant="outline">{ticket.data.category}</Badge>
              <TicketStatusSelect ticket={ticket.data} onStatusChanged={invalidate} />
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border p-2">
              {ticket.data.messages.length === 0 ? (
                <p className="py-4 text-center text-muted-foreground">No messages yet.</p>
              ) : (
                ticket.data.messages.map((m) => (
                  <div key={m.id} className="rounded-md bg-muted p-2">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{m.authorLabel}</span>
                      <span>{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1">{m.body}</p>
                  </div>
                ))
              )}
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (message.trim()) messageMutation.mutate(message.trim());
              }}
            >
              <Textarea
                rows={2}
                placeholder="Reply to this ticket…"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={messageMutation.isPending || !message.trim()} size="icon">
                {messageMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              </Button>
            </form>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Could not load this ticket.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

const columns: ColumnDef<SupportTicket>[] = [
  { accessorKey: 'subject', header: 'Subject' },
  { accessorKey: 'category', header: 'Category' },
  {
    accessorKey: 'priority',
    header: 'Priority',
    cell: ({ row }) => <Badge variant={priorityTone(row.original.priority)}>{row.original.priority}</Badge>,
  },
  { accessorKey: 'createdAt', header: 'Created', cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString() },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <TicketStatusSelect ticket={row.original} />,
  },
];

export default function SupportPage() {
  const tickets = useQuery({ queryKey: ['support-tickets'], queryFn: listSupportTickets });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="Support tickets" description="Customer and operator support requests." />
      <DataTable
        columns={columns}
        data={tickets.data ?? []}
        isLoading={tickets.isLoading}
        emptyMessage="No support tickets."
        onRowClick={(row) => setSelectedId(row.id)}
      />
      {selectedId && <TicketDetailDialog ticketId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
