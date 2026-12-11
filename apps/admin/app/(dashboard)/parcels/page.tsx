'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { bookParcel, listParcels, listStops, listTrips, updateParcelStatus, type Parcel } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

// Real status values and valid transitions, carried over from the page's previous implementation.
const PARCEL_STATUSES = ['BOOKED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'] as const;
const NEXT_STATUSES: Record<string, string[]> = { BOOKED: ['IN_TRANSIT', 'CANCELLED'], IN_TRANSIT: ['DELIVERED', 'CANCELLED'] };

const statusTone: Record<string, 'default' | 'secondary' | 'destructive'> = {
  BOOKED: 'secondary',
  IN_TRANSIT: 'default',
  DELIVERED: 'default',
  CANCELLED: 'destructive',
};

const bookSchema = z.object({
  tripId: z.string().min(1, 'Required'),
  fromStopId: z.string().min(1, 'Required'),
  toStopId: z.string().min(1, 'Required'),
  senderName: z.string().min(2, 'Required'),
  senderPhone: z.string().min(5, 'Required'),
  receiverName: z.string().min(2, 'Required'),
  receiverPhone: z.string().min(5, 'Required'),
  weightKg: z.coerce.number().positive('Must be greater than 0'),
});
type BookForm = z.infer<typeof bookSchema>;

function StatusCell({ parcel }: { parcel: Parcel }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (status: string) => updateParcelStatus(parcel.id, status),
    onSuccess: () => {
      toast.success('Parcel status updated');
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
    },
    onError: () => toast.error('Could not update parcel status'),
  });

  const nextOptions = NEXT_STATUSES[parcel.status] ?? [];

  return (
    <div className="flex items-center gap-2">
      <Badge variant={statusTone[parcel.status] ?? 'secondary'}>{parcel.status}</Badge>
      {nextOptions.length > 0 && (
        <Select value="" onValueChange={(v) => v && mutation.mutate(v)}>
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

const columns: ColumnDef<Parcel>[] = [
  { accessorKey: 'trackingCode', header: 'Tracking code' },
  { accessorKey: 'senderName', header: 'Sender' },
  { accessorKey: 'receiverName', header: 'Receiver' },
  { accessorKey: 'weightKg', header: 'Weight', cell: ({ row }) => `${row.original.weightKg} kg` },
  { accessorKey: 'feeCents', header: 'Fee', cell: ({ row }) => (row.original.feeCents / 100).toFixed(2) },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusCell parcel={row.original} /> },
];

function BookParcelDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const trips = useQuery({ queryKey: ['trips'], queryFn: () => listTrips(), enabled: open });
  const stops = useQuery({ queryKey: ['stops'], queryFn: listStops, enabled: open });

  const form = useForm<z.input<typeof bookSchema>, unknown, BookForm>({
    resolver: zodResolver(bookSchema),
    defaultValues: {
      tripId: '',
      fromStopId: '',
      toStopId: '',
      senderName: '',
      senderPhone: '',
      receiverName: '',
      receiverPhone: '',
      weightKg: 1,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: BookForm) => bookParcel(values),
    onSuccess: () => {
      toast.success('Parcel booked');
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      form.reset();
      setOpen(false);
    },
    onError: () => toast.error('Could not book parcel'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Book parcel
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Book parcel</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Trip</Label>
            <Select value={form.watch('tripId')} onValueChange={(v) => form.setValue('tripId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a trip" />
              </SelectTrigger>
              <SelectContent>
                {(trips.data ?? []).map((trip) => (
                  <SelectItem key={trip.id} value={trip.id}>
                    {trip.departureAtEthiopian} · {trip.status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.tripId && <p className="text-xs text-destructive">{form.formState.errors.tripId.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>From stop</Label>
              <Select value={form.watch('fromStopId')} onValueChange={(v) => form.setValue('fromStopId', v ?? '')}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a stop" />
                </SelectTrigger>
                <SelectContent>
                  {(stops.data ?? []).map((stop) => (
                    <SelectItem key={stop.id} value={stop.id}>
                      {stop.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>To stop</Label>
              <Select value={form.watch('toStopId')} onValueChange={(v) => form.setValue('toStopId', v ?? '')}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a stop" />
                </SelectTrigger>
                <SelectContent>
                  {(stops.data ?? []).map((stop) => (
                    <SelectItem key={stop.id} value={stop.id}>
                      {stop.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="senderName">Sender name</Label>
              <Input id="senderName" {...form.register('senderName')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senderPhone">Sender phone</Label>
              <Input id="senderPhone" {...form.register('senderPhone')} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="receiverName">Receiver name</Label>
              <Input id="receiverName" {...form.register('receiverName')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="receiverPhone">Receiver phone</Label>
              <Input id="receiverPhone" {...form.register('receiverPhone')} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="weightKg">Weight (kg)</Label>
            <Input id="weightKg" type="number" min={0.1} step={0.1} {...form.register('weightKg')} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Book parcel
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function ParcelsPage() {
  const parcels = useQuery({ queryKey: ['parcels'], queryFn: listParcels });

  return (
    <div className="space-y-6">
      <PageHeader title="Parcels" description="Courier parcels carried on your trips." action={<BookParcelDialog />} />
      <DataTable columns={columns} data={parcels.data ?? []} isLoading={parcels.isLoading} emptyMessage="No parcels yet." />
    </div>
  );
}
