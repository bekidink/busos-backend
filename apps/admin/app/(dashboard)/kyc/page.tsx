'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { listKycSubjects, reviewKycSubject, type KycSubject } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

// Real enum values confirmed in services/kyc/prisma/schema.prisma.
const VERIFICATION_LEVELS = ['UNVERIFIED', 'BASIC', 'FULL'] as const;
const VERIFICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

const reviewSchema = z.object({
  verificationLevel: z.enum(VERIFICATION_LEVELS),
  status: z.enum(VERIFICATION_STATUSES),
  reviewNote: z.string().optional(),
});
type ReviewForm = z.infer<typeof reviewSchema>;

const statusTone: Record<(typeof VERIFICATION_STATUSES)[number], 'default' | 'secondary' | 'destructive'> = {
  PENDING: 'secondary',
  APPROVED: 'default',
  REJECTED: 'destructive',
};

function asLevel(value: string): (typeof VERIFICATION_LEVELS)[number] {
  return (VERIFICATION_LEVELS as readonly string[]).includes(value) ? (value as (typeof VERIFICATION_LEVELS)[number]) : 'UNVERIFIED';
}
function asStatus(value: string): (typeof VERIFICATION_STATUSES)[number] {
  return (VERIFICATION_STATUSES as readonly string[]).includes(value) ? (value as (typeof VERIFICATION_STATUSES)[number]) : 'PENDING';
}

const columns: ColumnDef<KycSubject>[] = [
  { accessorKey: 'subjectType', header: 'Subject type' },
  { accessorKey: 'displayName', header: 'Name' },
  { accessorKey: 'verificationLevel', header: 'Verification level' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant={statusTone[asStatus(row.original.status)]}>{row.original.status}</Badge>,
  },
  {
    accessorKey: 'consentGivenAt',
    header: 'Consent',
    cell: ({ row }) => (row.original.consentGivenAt ? new Date(row.original.consentGivenAt).toLocaleDateString() : 'Not yet given'),
  },
];

function ReviewDialog({ subject, onClose }: { subject: KycSubject; onClose: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm<ReviewForm>({
    resolver: zodResolver(reviewSchema),
    defaultValues: {
      verificationLevel: asLevel(subject.verificationLevel),
      status: asStatus(subject.status),
      reviewNote: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: ReviewForm) => reviewKycSubject(subject.id, values),
    onSuccess: () => {
      toast.success('Subject reviewed');
      queryClient.invalidateQueries({ queryKey: ['kyc-subjects'] });
      onClose();
    },
    onError: () => toast.error('Could not save the review — consent may not have been given yet.'),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review {subject.displayName}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Verification level</Label>
            <Select
              value={form.watch('verificationLevel')}
              onValueChange={(v) => form.setValue('verificationLevel', v as ReviewForm['verificationLevel'])}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VERIFICATION_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>
                    {level}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={form.watch('status')} onValueChange={(v) => form.setValue('status', v as ReviewForm['status'])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VERIFICATION_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reviewNote">Review note (optional)</Label>
            <Textarea id="reviewNote" rows={3} {...form.register('reviewNote')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Save review
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function KycPage() {
  const subjects = useQuery({ queryKey: ['kyc-subjects'], queryFn: listKycSubjects });
  const [selected, setSelected] = useState<KycSubject | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="KYC" description="Review verification subjects for your operation." />
      <DataTable
        columns={columns}
        data={subjects.data ?? []}
        isLoading={subjects.isLoading}
        emptyMessage="No KYC subjects yet."
        onRowClick={setSelected}
      />
      {selected && <ReviewDialog subject={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
