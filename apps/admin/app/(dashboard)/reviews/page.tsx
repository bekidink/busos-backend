'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Loader2, Star } from 'lucide-react';
import { toast } from 'sonner';
import { listReviews, getReviewSummary, moderateReview, type Review, type ReviewStatus } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const PAGE_SIZE = 20;
const ALL = '__all__';

function RatingStars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={`size-3.5 ${i < rating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`} />
      ))}
    </span>
  );
}

function ModerateCell({ review }: { review: Review }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (status: ReviewStatus) => moderateReview(review.id, status),
    onSuccess: (updated) => {
      toast.success(`Review ${updated.status === 'PUBLISHED' ? 'published' : 'hidden'}`);
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update review'),
  });

  const next: ReviewStatus = review.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED';

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate(next)}
    >
      {mutation.isPending && <Loader2 className="animate-spin" />}
      {next === 'HIDDEN' ? 'Hide' : 'Publish'}
    </Button>
  );
}

export default function ReviewsPage() {
  const [tripId, setTripId] = useState('');
  const [status, setStatus] = useState<ReviewStatus | ''>('');
  const [minRating, setMinRating] = useState<string>('');
  const [maxRating, setMaxRating] = useState<string>('');
  const [page, setPage] = useState(1);

  const appliedFilters = {
    tripId: tripId.trim() || undefined,
    status: status || undefined,
    minRating: minRating ? Number(minRating) : undefined,
    maxRating: maxRating ? Number(maxRating) : undefined,
    page,
    limit: PAGE_SIZE,
  };

  const reviews = useQuery({
    queryKey: ['reviews', appliedFilters],
    queryFn: () => listReviews(appliedFilters),
  });

  const summary = useQuery({
    queryKey: ['review-summary', tripId],
    queryFn: () => getReviewSummary(tripId.trim()),
    enabled: !!tripId.trim(),
  });

  const columns: ColumnDef<Review>[] = [
    { id: 'pnr', header: 'PNR', cell: ({ row }) => row.original.booking?.pnr ?? '—' },
    { id: 'passenger', header: 'Passenger', cell: ({ row }) => row.original.booking?.passengerName ?? '—' },
    { accessorKey: 'tripId', header: 'Trip', cell: ({ row }) => <span title={row.original.tripId}>{row.original.tripId.slice(0, 8)}…</span> },
    { id: 'rating', header: 'Rating', cell: ({ row }) => <RatingStars rating={row.original.rating} /> },
    { accessorKey: 'comment', header: 'Comment', cell: ({ row }) => row.original.comment ?? '—' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'PUBLISHED' ? 'default' : 'secondary'}>{row.original.status}</Badge>,
    },
    { accessorKey: 'createdAt', header: 'Submitted', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
    { id: 'moderate', header: 'Moderate', cell: ({ row }) => <ModerateCell review={row.original} /> },
  ];

  const meta = reviews.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Reviews" description="Passenger feedback submitted after completed trips, with staff moderation." />

      <Card className="max-w-sm">
        <CardHeader className="flex-row items-center gap-2 space-y-0">
          <Star className="size-4 text-muted-foreground" />
          <CardTitle className="text-sm font-medium text-muted-foreground">Trip rating summary</CardTitle>
        </CardHeader>
        <CardContent>
          {!tripId.trim() ? (
            <p className="text-sm text-muted-foreground">Enter a trip ID in the filters below to see its average rating.</p>
          ) : summary.isLoading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : summary.data ? (
            <div className="flex items-center gap-3">
              <p className="text-2xl font-semibold">{summary.data.averageRating ?? '—'}</p>
              <p className="text-sm text-muted-foreground">{summary.data.count} published review{summary.data.count === 1 ? '' : 's'}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No data for this trip.</p>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="filter-trip">Trip ID</Label>
          <Input
            id="filter-trip"
            placeholder="trip UUID"
            value={tripId}
            onChange={(e) => {
              setTripId(e.target.value);
              setPage(1);
            }}
            className="w-64"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status || ALL}
            onValueChange={(v) => {
              setStatus(!v || v === ALL ? '' : (v as ReviewStatus));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              <SelectItem value="PUBLISHED">Published</SelectItem>
              <SelectItem value="HIDDEN">Hidden</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-min">Min rating</Label>
          <Input
            id="filter-min"
            type="number"
            min={1}
            max={5}
            value={minRating}
            onChange={(e) => {
              setMinRating(e.target.value);
              setPage(1);
            }}
            className="w-24"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-max">Max rating</Label>
          <Input
            id="filter-max"
            type="number"
            min={1}
            max={5}
            value={maxRating}
            onChange={(e) => {
              setMaxRating(e.target.value);
              setPage(1);
            }}
            className="w-24"
          />
        </div>
      </div>

      <DataTable columns={columns} data={reviews.data?.items ?? []} isLoading={reviews.isLoading} emptyMessage="No reviews match these filters." />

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
