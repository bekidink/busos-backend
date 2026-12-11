'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Luggage, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  BAGGAGE_STATUSES,
  checkInBaggage,
  getBaggageByTag,
  listBaggage,
  updateBaggageStatus,
  type Baggage,
  type BaggageStatus,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

// Sequential forward flow (CHECKED_IN -> LOADED -> UNLOADED -> CLAIMED), plus a LOST escape
// hatch from any non-terminal, non-CLAIMED state - mirrors parcel/src/baggage.service.ts TRANSITIONS.
const NEXT_STATUSES: Record<BaggageStatus, BaggageStatus[]> = {
  CHECKED_IN: ['LOADED', 'LOST'],
  LOADED: ['UNLOADED', 'LOST'],
  UNLOADED: ['CLAIMED', 'LOST'],
  CLAIMED: [],
  LOST: [],
};

const statusTone: Record<BaggageStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  CHECKED_IN: 'secondary',
  LOADED: 'default',
  UNLOADED: 'outline',
  CLAIMED: 'default',
  LOST: 'destructive',
};

const NO_STATUS = '__all_statuses__';

const checkInSchema = z.object({
  bookingId: z.string().min(1, 'Required'),
  tripId: z.string().min(1, 'Required'),
  weightKg: z.coerce.number().positive('Must be greater than 0').optional(),
});
type CheckInForm = z.infer<typeof checkInSchema>;

function CheckInBaggageDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const form = useForm<z.input<typeof checkInSchema>, unknown, CheckInForm>({
    resolver: zodResolver(checkInSchema),
    defaultValues: { bookingId: '', tripId: '', weightKg: undefined },
  });

  const mutation = useMutation({
    mutationFn: (values: CheckInForm) => checkInBaggage(values),
    onSuccess: (bag) => {
      toast.success(`Baggage checked in - tag ${bag.tagNumber}`);
      queryClient.invalidateQueries({ queryKey: ['baggage'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not check in baggage'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Check in baggage
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check in baggage</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bag-booking">Booking ID</Label>
            <Input id="bag-booking" {...form.register('bookingId')} />
            {form.formState.errors.bookingId && <p className="text-xs text-destructive">{form.formState.errors.bookingId.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bag-trip">Trip ID</Label>
            <Input id="bag-trip" {...form.register('tripId')} />
            {form.formState.errors.tripId && <p className="text-xs text-destructive">{form.formState.errors.tripId.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bag-weight">Weight (kg, optional)</Label>
            <Input id="bag-weight" type="number" min={0.1} step={0.1} {...form.register('weightKg')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Check in
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StatusCell({ bag }: { bag: Baggage }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (status: BaggageStatus) => updateBaggageStatus(bag.id, status),
    onSuccess: () => {
      toast.success('Baggage status updated');
      queryClient.invalidateQueries({ queryKey: ['baggage'] });
      queryClient.invalidateQueries({ queryKey: ['baggage-by-tag'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update baggage status'),
  });

  const nextOptions = NEXT_STATUSES[bag.status] ?? [];

  return (
    <div className="flex items-center gap-2">
      <Badge variant={statusTone[bag.status]}>{bag.status}</Badge>
      {nextOptions.length > 0 && (
        <Select value="" onValueChange={(v) => v && mutation.mutate(v as BaggageStatus)}>
          <SelectTrigger size="sm" className="w-auto" disabled={mutation.isPending}>
            <SelectValue placeholder="Move to…" />
          </SelectTrigger>
          <SelectContent>
            {nextOptions.map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

function ClaimDeskLookup() {
  const [tag, setTag] = useState('');
  const [searched, setSearched] = useState<string | null>(null);

  const result = useQuery({
    queryKey: ['baggage-by-tag', searched],
    queryFn: () => getBaggageByTag(searched!),
    enabled: !!searched,
    retry: false,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm text-muted-foreground">Claim-desk lookup</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="tag-lookup">Tag number</Label>
            <Input id="tag-lookup" placeholder="BAG-XXXXXX" value={tag} onChange={(e) => setTag(e.target.value)} className="w-48" />
          </div>
          <Button variant="outline" onClick={() => setSearched(tag.trim())} disabled={!tag.trim()}>
            {result.isFetching ? <Loader2 className="animate-spin" /> : <Search />}
            Look up
          </Button>
        </div>
        {searched && (
          <div className="text-sm">
            {result.isLoading ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            ) : result.isError ? (
              <p className="text-destructive">No baggage found with that tag.</p>
            ) : result.data ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
                <Luggage className="size-5 text-muted-foreground" />
                <span className="font-medium">{result.data.tagNumber}</span>
                <StatusCell bag={result.data} />
                <span className="text-muted-foreground">Booking {result.data.bookingId}</span>
                {result.data.weightKg != null && <span className="text-muted-foreground">{result.data.weightKg} kg</span>}
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function BaggagePage() {
  const [status, setStatus] = useState<BaggageStatus | undefined>(undefined);
  const [bookingId, setBookingId] = useState('');
  const [tripId, setTripId] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [filters, setFilters] = useState<{ bookingId?: string; tripId?: string; status?: BaggageStatus; tagNumber?: string }>({});

  const baggage = useQuery({ queryKey: ['baggage', filters], queryFn: () => listBaggage(filters) });

  const applyFilters = () =>
    setFilters({
      bookingId: bookingId || undefined,
      tripId: tripId || undefined,
      status,
      tagNumber: tagNumber || undefined,
    });

  const columns: ColumnDef<Baggage>[] = [
    { accessorKey: 'tagNumber', header: 'Tag' },
    { accessorKey: 'bookingId', header: 'Booking' },
    { accessorKey: 'tripId', header: 'Trip' },
    { id: 'weight', header: 'Weight', cell: ({ row }) => (row.original.weightKg != null ? `${row.original.weightKg} kg` : '—') },
    { id: 'status', header: 'Status', cell: ({ row }) => <StatusCell bag={row.original} /> },
    { accessorKey: 'createdAt', header: 'Checked in', cell: ({ row }) => new Date(row.original.createdAt).toLocaleString() },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Baggage"
        description="Passenger checked-baggage tracking, from check-in through to claim."
        action={<CheckInBaggageDialog />}
      />

      <ClaimDeskLookup />

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="filter-tag">Tag number</Label>
          <Input id="filter-tag" placeholder="BAG-XXXXXX" value={tagNumber} onChange={(e) => setTagNumber(e.target.value)} className="w-40" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-booking">Booking ID</Label>
          <Input id="filter-booking" value={bookingId} onChange={(e) => setBookingId(e.target.value)} className="w-48" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-trip">Trip ID</Label>
          <Input id="filter-trip" value={tripId} onChange={(e) => setTripId(e.target.value)} className="w-48" />
        </div>
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select value={status ?? NO_STATUS} onValueChange={(v) => setStatus(!v || v === NO_STATUS ? undefined : (v as BaggageStatus))}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_STATUS}>All statuses</SelectItem>
              {BAGGAGE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={applyFilters}>
          {baggage.isFetching && <Loader2 className="animate-spin" />}
          Apply filters
        </Button>
      </div>

      <DataTable columns={columns} data={baggage.data ?? []} isLoading={baggage.isLoading} emptyMessage="No baggage records match these filters." />
    </div>
  );
}
