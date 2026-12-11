'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  claimPlatformKycSubmission,
  decidePlatformKycSubmission,
  listAllTenants,
  listPlatformKycSubmissions,
  type PlatformKycSubmission,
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const SUBMISSION_STATUSES = ['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_MORE_INFO'] as const;
const DECISIONS = ['APPROVED', 'REJECTED', 'NEEDS_MORE_INFO'] as const;
const CLAIMABLE_FROM = new Set(['PENDING', 'NEEDS_MORE_INFO']);
const PAGE_SIZE = 20;

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function statusTone(status: string): 'default' | 'secondary' | 'destructive' {
  if (status === 'APPROVED') return 'default';
  if (status === 'REJECTED') return 'destructive';
  return 'secondary';
}

function ReviewDialog({ submission, tenantLabel, onClose }: { submission: PlatformKycSubmission; tenantLabel: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<(typeof DECISIONS)[number]>('APPROVED');
  const [notes, setNotes] = useState('');

  const claimMutation = useMutation({
    mutationFn: () => claimPlatformKycSubmission(submission.id),
    onSuccess: () => {
      toast.success('Submission claimed - now in review');
      queryClient.invalidateQueries({ queryKey: ['platform-kyc-submissions'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not claim this submission')),
  });

  const decideMutation = useMutation({
    mutationFn: () => decidePlatformKycSubmission(submission.id, { decision, notes: notes || undefined }),
    onSuccess: () => {
      toast.success('Decision recorded');
      queryClient.invalidateQueries({ queryKey: ['platform-kyc-submissions'] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not record this decision')),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{submission.displayName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-xs text-muted-foreground">Tenant</p>
              <p>{tenantLabel}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Subject type</p>
              <p>{submission.subjectType}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Verification level</p>
              <p>{submission.verificationLevel}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <Badge variant={statusTone(submission.status)}>{submission.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Consent given</p>
              <p>{submission.consentGivenAt ? new Date(submission.consentGivenAt).toLocaleString() : 'Not yet given'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Submitted</p>
              <p>{new Date(submission.createdAt).toLocaleString()}</p>
            </div>
          </div>

          {submission.reviewNote && (
            <div>
              <p className="text-xs text-muted-foreground">Last review note</p>
              <p className="rounded-md bg-muted p-2">{submission.reviewNote}</p>
              {submission.reviewedAt && (
                <p className="mt-1 text-xs text-muted-foreground">Reviewed {new Date(submission.reviewedAt).toLocaleString()}</p>
              )}
            </div>
          )}

          {CLAIMABLE_FROM.has(submission.status) && (
            <Button onClick={() => claimMutation.mutate()} disabled={claimMutation.isPending} className="w-full">
              {claimMutation.isPending && <Loader2 className="animate-spin" />}
              Claim for review
            </Button>
          )}

          {submission.status === 'IN_REVIEW' && (
            <div className="space-y-3 border-t pt-3">
              <div className="space-y-1.5">
                <Label>Decision</Label>
                <Select value={decision} onValueChange={(v) => setDecision((v ?? 'APPROVED') as (typeof DECISIONS)[number])}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DECISIONS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="notes">Notes (optional)</Label>
                <Textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
          )}
        </div>
        {submission.status === 'IN_REVIEW' && (
          <DialogFooter>
            <Button onClick={() => decideMutation.mutate()} disabled={decideMutation.isPending}>
              {decideMutation.isPending && <Loader2 className="animate-spin" />}
              Save decision
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function PlatformKycPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<string>('ALL');
  const [tenantSlug, setTenantSlug] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlatformKycSubmission | null>(null);

  const tenants = useQuery({ queryKey: ['platform-tenants'], queryFn: listAllTenants, enabled: !!user?.isSuperAdmin });
  const tenantById = new Map((tenants.data ?? []).map((t) => [t.id, t]));

  const submissions = useQuery({
    queryKey: ['platform-kyc-submissions', status, tenantSlug, page],
    queryFn: () =>
      listPlatformKycSubmissions({
        status: status === 'ALL' ? undefined : status,
        tenantSlug: tenantSlug || undefined,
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
        <p className="text-sm">Platform KYC review is restricted to BusOS super-admins.</p>
      </div>
    );
  }

  const columns: ColumnDef<PlatformKycSubmission>[] = [
    { accessorKey: 'displayName', header: 'Name' },
    { accessorKey: 'subjectType', header: 'Subject type' },
    {
      id: 'tenant',
      header: 'Tenant',
      cell: ({ row }) => tenantById.get(row.original.tenantId)?.name ?? row.original.tenantId.slice(0, 8),
    },
    { accessorKey: 'verificationLevel', header: 'Verification level' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={statusTone(row.original.status)}>{row.original.status}</Badge>,
    },
    { accessorKey: 'createdAt', header: 'Submitted', cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString() },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        CLAIMABLE_FROM.has(row.original.status) ? (
          <ClaimButton submission={row.original} />
        ) : null,
    },
  ];

  const meta = submissions.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title="KYC review" description="Cross-tenant verification submissions awaiting platform review." />

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {SUBMISSION_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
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
      </div>

      <DataTable
        columns={columns}
        data={submissions.data?.items ?? []}
        isLoading={submissions.isLoading}
        emptyMessage="No KYC submissions match these filters."
        onRowClick={setSelected}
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

      {selected && (
        <ReviewDialog
          submission={selected}
          tenantLabel={tenantById.get(selected.tenantId)?.name ?? selected.tenantId}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function ClaimButton({ submission }: { submission: PlatformKycSubmission }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => claimPlatformKycSubmission(submission.id),
    onSuccess: () => {
      toast.success('Submission claimed - now in review');
      queryClient.invalidateQueries({ queryKey: ['platform-kyc-submissions'] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not claim this submission')),
  });

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={mutation.isPending}
      onClick={(e) => {
        e.stopPropagation();
        mutation.mutate();
      }}
    >
      {mutation.isPending && <Loader2 className="animate-spin" />}
      Claim
    </Button>
  );
}
