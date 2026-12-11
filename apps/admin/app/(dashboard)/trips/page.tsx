'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, createTrip, listRoutes, listTrips, listVehicles, type Trip, type Vehicle } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

const tripSchema = z
  .object({
    routeId: z.string().min(1, 'Required'),
    vehicleId: z.string().min(1, 'Required'),
    departureAt: z.string().min(1, 'Required'),
    basePrice: z.coerce.number().min(0),
    tripType: z.enum(['PASSENGER', 'CARGO']),
    cargoCapacityKg: z.coerce.number().min(0).optional(),
  })
  .refine((v) => v.tripType !== 'CARGO' || v.cargoCapacityKg !== undefined, {
    message: 'Required for cargo trips',
    path: ['cargoCapacityKg'],
  });
type TripForm = z.infer<typeof tripSchema>;

const statusTone: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  SCHEDULED: 'secondary',
  BOARDING: 'default',
  DEPARTED: 'default',
  DELAYED: 'destructive',
  COMPLETED: 'outline',
  CANCELLED: 'destructive',
};

// DELAYED and CANCELLED both map to the `destructive` badge variant (there's no built-in
// "warning/amber" variant) - this class override gives DELAYED a visually distinct amber tone
// so it doesn't read as an outright cancellation at a glance.
const statusClassName: Record<string, string> = {
  DELAYED: 'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-400',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={statusTone[status] ?? 'outline'} className={statusClassName[status]}>
      {status}
    </Badge>
  );
}

const columns: ColumnDef<Trip>[] = [
  {
    accessorKey: 'departureAt',
    header: 'Departure',
    cell: ({ row }) => (
      <div>
        <p className="font-medium">{new Date(row.original.departureAt).toLocaleString()}</p>
        <p className="text-xs text-muted-foreground">{row.original.departureAtEthiopian}</p>
      </div>
    ),
  },
  {
    accessorKey: 'tripType',
    header: 'Type',
    cell: ({ row }) => <Badge variant="outline">{row.original.tripType}</Badge>,
  },
  {
    accessorKey: 'basePriceCents',
    header: 'Base price',
    cell: ({ row }) => `${row.original.currency} ${(row.original.basePriceCents / 100).toFixed(2)}`,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

function CreateTripDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles });

  const form = useForm<z.input<typeof tripSchema>, unknown, TripForm>({
    resolver: zodResolver(tripSchema),
    defaultValues: { routeId: '', vehicleId: '', departureAt: '', basePrice: 500, tripType: 'PASSENGER', cargoCapacityKg: undefined },
  });

  const tripType = form.watch('tripType');

  const mutation = useMutation({
    mutationFn: (values: TripForm) =>
      createTrip({
        routeId: values.routeId,
        vehicleId: values.vehicleId,
        departureAt: new Date(values.departureAt).toISOString(),
        basePriceCents: Math.round(values.basePrice * 100),
        tripType: values.tripType,
        ...(values.tripType === 'CARGO' ? { cargoCapacityKg: values.cargoCapacityKg } : {}),
      }),
    onSuccess: () => {
      toast.success('Trip created');
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      form.reset();
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not create trip - check the vehicle has no expired documents.')),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus />
            Create trip
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create trip</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Trip type</Label>
            <Select value={tripType} onValueChange={(v) => form.setValue('tripType', (v as TripForm['tripType']) ?? 'PASSENGER')}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PASSENGER">Passenger</SelectItem>
                <SelectItem value="CARGO">Cargo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Route</Label>
            <Select value={form.watch('routeId')} onValueChange={(v) => form.setValue('routeId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a route" />
              </SelectTrigger>
              <SelectContent>
                {routes.data?.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.routeId && <p className="text-xs text-destructive">{form.formState.errors.routeId.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Vehicle</Label>
            <Select value={form.watch('vehicleId')} onValueChange={(v) => form.setValue('vehicleId', v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a vehicle" />
              </SelectTrigger>
              <SelectContent>
                {vehicles.data?.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.plateNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.formState.errors.vehicleId && <p className="text-xs text-destructive">{form.formState.errors.vehicleId.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="departureAt">Departure</Label>
            <Input id="departureAt" type="datetime-local" {...form.register('departureAt')} />
            {form.formState.errors.departureAt && (
              <p className="text-xs text-destructive">{form.formState.errors.departureAt.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="basePrice">Base price</Label>
            <Input id="basePrice" type="number" min={0} step="0.01" {...form.register('basePrice')} />
          </div>
          {tripType === 'CARGO' && (
            <div className="space-y-1.5">
              <Label htmlFor="cargoCapacityKg">Cargo capacity (kg)</Label>
              <Input id="cargoCapacityKg" type="number" min={0} step="1" {...form.register('cargoCapacityKg')} />
              {form.formState.errors.cargoCapacityKg && (
                <p className="text-xs text-destructive">{form.formState.errors.cargoCapacityKg.message}</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              Create trip
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TRIP_STATUSES = ['SCHEDULED', 'BOARDING', 'DEPARTED', 'DELAYED', 'COMPLETED', 'CANCELLED'] as const;
const TRIP_TYPES = ['PASSENGER', 'CARGO'] as const;

export default function TripsPage() {
  const router = useRouter();
  const [vehicleId, setVehicleId] = useState('');
  const [status, setStatus] = useState('');
  const [tripType, setTripType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles });
  const trips = useQuery({
    queryKey: ['trips', vehicleId, status, tripType, from, to],
    queryFn: () =>
      listTrips({
        ...(vehicleId ? { vehicleId } : {}),
        ...(status ? { status } : {}),
        ...(tripType ? { tripType } : {}),
        ...(from ? { from: new Date(from).toISOString() } : {}),
        ...(to ? { to: new Date(to).toISOString() } : {}),
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Trips" description="Scheduled departures for your fleet." action={<CreateTripDialog />} />

      <div className="flex flex-wrap gap-3">
        <div className="w-56 space-y-1.5">
          <Label>Vehicle</Label>
          <Select value={vehicleId || 'all'} onValueChange={(v) => setVehicleId(v === 'all' ? '' : (v ?? ''))}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All vehicles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All vehicles</SelectItem>
              {vehicles.data?.map((v: Vehicle) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.plateNumber}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-48 space-y-1.5">
          <Label>Status</Label>
          <Select value={status || 'all'} onValueChange={(v) => setStatus(v === 'all' ? '' : (v ?? ''))}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {TRIP_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-44 space-y-1.5">
          <Label>Trip type</Label>
          <Select value={tripType || 'all'} onValueChange={(v) => setTripType(v === 'all' ? '' : (v ?? ''))}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {TRIP_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-48 space-y-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="w-48 space-y-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={trips.data ?? []}
        isLoading={trips.isLoading}
        emptyMessage="No trips scheduled yet."
        onRowClick={(trip) => router.push(`/trips/${trip.id}`)}
      />
    </div>
  );
}
