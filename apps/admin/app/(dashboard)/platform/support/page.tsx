'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Loader2, Send, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  addTicketMessage,
  ApiError,
  assignSupportTicket,
  getSupportTicketDetail,
  listAllTenants,
  listPlatformSupportTickets,
  updateTicketStatus,
  type PlatformSupportTicket,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
const CATEGORIES = ['GENERAL', 'BOOKING', 'PAYMENT', 'VEHICLE', 'BUG', 'SERVICE_ISSUE', 'COMPLAINT', 'OTHER'] as const;
const PAGE_SIZE = 20;

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function priorityTone(priority: string): 'default' | 'secondary' | 'destructive' {
  if (priority === 'HIGH') return 'destructive';
  if (priority === 'LOW') return 'secondary';
  return 'default';
}

function statusTone(status: string): 'default' | 'secondary' | 'destructive' {
  if (status === 'RESOLVED' || status === 'CLOSED') return 'secondary';
  if (status === 'IN_PROGRESS') return 'default';
  return 'destructive';
}

function TicketDetailDialog({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [assignee, setAssignee] = useState('');

  const ticket = useQuery({ queryKey: ['support-ticket', ticketId], queryFn: () => getSupportTicketDetail(ticketId) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['support-ticket', ticketId] });
    queryClient.invalidateQueries({ queryKey: ['platform-support-tickets'] });
  };

  const statusMutation = useMutation({
    mutationFn: (status: string) => updateTicketStatus(ticketId, status),
    onSuccess: () => {
      toast.success('Ticket status updated');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update ticket status')),
  });

  const messageMutation = useMutation({
    mutationFn: (body: string) => addTicketMessage(ticketId, body),
    onSuccess: () => {
      setMessage('');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not post message')),
  });

  const assignMutation = useMutation({
    mutationFn: (assignedToUserId: string) => assignSupportTicket(ticketId, assignedToUserId),
    onSuccess: () => {
      toast.success('Ticket reassigned');
      setAssignee('');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not reassign this ticket')),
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
              <Select value={ticket.data.status} onValueChange={(v) => v && statusMutation.mutate(v)} disabled={statusMutation.isPending}>
                <SelectTrigger size="sm" className="w-36">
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
                placeholder="Reply as platform-admin…"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={messageMutation.isPending || !message.trim()} size="icon">
                {messageMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              </Button>
            </form>

            <div className="space-y-1.5 border-t pt-3">
              <Label htmlFor="assignee">Reassign to (user id)</Label>
              <div className="flex gap-2">
                <Input id="assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="user UUID" />
                <Button
                  variant="outline"
                  disabled={assignMutation.isPending || !assignee.trim()}
                  onClick={() => assignMutation.mutate(assignee.trim())}
                >
                  {assignMutation.isPending && <Loader2 className="animate-spin" />}
                  Assign
                </Button>
              </div>
              {ticket.data.assignedToUserId && (
                <p className="text-xs text-muted-foreground">Currently assigned to {ticket.data.assignedToUserId}</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Could not load this ticket.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function PlatformSupportPage() {
  const { user } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('');
  const [status, setStatus] = useState('ALL');
  const [priority, setPriority] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants, enabled: !!user?.isSuperAdmin });
  const tenantById = new Map((tenants.data ?? []).map((t) => [t.id, t]));

  const tickets = useQuery({
    queryKey: ['platform-support-tickets', tenantSlug, status, priority, category, page],
    queryFn: () =>
      listPlatformSupportTickets({
        tenantSlug: tenantSlug || undefined,
        status: status === 'ALL' ? undefined : status,
        priority: priority === 'ALL' ? undefined : priority,
        category: category === 'ALL' ? undefined : category,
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
        <p className="text-sm">Cross-tenant support is restricted to BusOS super-admins.</p>
      </div>
    );
  }

  const columns: ColumnDef<PlatformSupportTicket>[] = [
    { accessorKey: 'subject', header: 'Subject' },
    {
      id: 'tenant',
      header: 'Tenant',
      cell: ({ row }) => tenantById.get(row.original.tenantId)?.name ?? row.original.tenantId.slice(0, 8),
    },
    { accessorKey: 'category', header: 'Category' },
    {
      accessorKey: 'priority',
      header: 'Priority',
      cell: ({ row }) => <Badge variant={priorityTone(row.original.priority)}>{row.original.priority}</Badge>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={statusTone(row.original.status)}>{row.original.status}</Badge>,
    },
    { accessorKey: 'createdAt', header: 'Created', cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString() },
  ];

  const meta = tickets.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Support tickets" description="Cross-tenant support tickets across every BusOS operator." />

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
            <SelectTrigger className="w-40">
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
          <Label>Priority</Label>
          <Select
            value={priority}
            onValueChange={(v) => {
              setPriority(v ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All priorities</SelectItem>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) => {
              setCategory(v ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All categories</SelectItem>
              {CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={tickets.data?.items ?? []}
        isLoading={tickets.isLoading}
        emptyMessage="No support tickets match these filters."
        onRowClick={(row) => setSelectedId(row.id)}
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

      {selectedId && <TicketDetailDialog ticketId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
