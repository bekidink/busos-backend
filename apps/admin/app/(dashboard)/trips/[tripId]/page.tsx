'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  assignCrew,
  boardTicket,
  confirmBooking,
  delayTrip,
  deleteTrip,
  getAvailability,
  getManifest,
  getOccupancy,
  getTrip,
  getTripInventory,
  holdSeats,
  listCrew,
  listRoutes,
  listStops,
  listVehicles,
  releaseSeatHold,
  rescheduleTrip,
  updateTripStatus,
  type InventorySeat,
  type ManifestEntry,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';

const NEXT_STATUS: Record<string, string[]> = {
  SCHEDULED: ['BOARDING', 'CANCELLED'],
  BOARDING: ['DEPARTED', 'CANCELLED'],
  DEPARTED: ['COMPLETED'],
  DELAYED: ['BOARDING', 'DEPARTED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const statusTone: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  SCHEDULED: 'secondary',
  BOARDING: 'default',
  DEPARTED: 'default',
  DELAYED: 'destructive',
  COMPLETED: 'outline',
  CANCELLED: 'destructive',
};

// DELAYED and CANCELLED both map to the `destructive` badge variant (no built-in warning/amber
// variant exists) - this override gives DELAYED a distinct amber tone instead of reading as an
// outright cancellation.
const statusClassName: Record<string, string> = {
  DELAYED: 'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-400',
};

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function RescheduleTripDialog({
  tripId,
  departureAt,
  routeId,
  vehicleId,
  canChangeVehicleOrRoute,
}: {
  tripId: string;
  departureAt: string;
  routeId: string;
  vehicleId: string;
  canChangeVehicleOrRoute: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [newDepartureAt, setNewDepartureAt] = useState(() => toLocalDateTimeInput(departureAt));
  const [newRouteId, setNewRouteId] = useState(routeId);
  const [newVehicleId, setNewVehicleId] = useState(vehicleId);
  const queryClient = useQueryClient();
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes, enabled: open });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles, enabled: open });

  const mutation = useMutation({
    mutationFn: () => {
      const data: { departureAt?: string; vehicleId?: string; routeId?: string } = {};
      const iso = new Date(newDepartureAt).toISOString();
      if (iso !== new Date(departureAt).toISOString()) data.departureAt = iso;
      if (newRouteId !== routeId) data.routeId = newRouteId;
      if (newVehicleId !== vehicleId) data.vehicleId = newVehicleId;
      return rescheduleTrip(tripId, data);
    },
    onSuccess: () => {
      toast.success('Trip rescheduled');
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not reschedule trip'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">Reschedule</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reschedule trip</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="newDepartureAt">Departure</Label>
            <Input
              id="newDepartureAt"
              type="datetime-local"
              value={newDepartureAt}
              onChange={(e) => setNewDepartureAt(e.target.value)}
            />
          </div>
          {canChangeVehicleOrRoute && (
            <>
              <div className="space-y-1.5">
                <Label>Route</Label>
                <Select value={newRouteId} onValueChange={(v) => setNewRouteId(v ?? routeId)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {routes.data?.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Vehicle</Label>
                <Select value={newVehicleId} onValueChange={(v) => setNewVehicleId(v ?? vehicleId)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {vehicles.data?.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.plateNumber}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          {!canChangeVehicleOrRoute && (
            <p className="text-xs text-muted-foreground">
              Route and vehicle can only be changed while a trip is still SCHEDULED.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DelayTripDialog({ tripId }: { tripId: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'minutes' | 'time'>('minutes');
  const [delayMinutes, setDelayMinutes] = useState('15');
  const [newDepartureTime, setNewDepartureTime] = useState('');
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () =>
      delayTrip(tripId, {
        reason,
        ...(mode === 'minutes'
          ? { delayMinutes: Number(delayMinutes) }
          : { newDepartureTime: new Date(newDepartureTime).toISOString() }),
      }),
    onSuccess: () => {
      toast.success('Trip delayed');
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      setReason('');
      setOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not delay trip')),
  });

  const canSubmit =
    reason.trim().length >= 2 && (mode === 'minutes' ? Number(delayMinutes) > 0 : !!newDepartureTime);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">Delay trip</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delay trip</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Delay by</Label>
            <Select value={mode} onValueChange={(v) => setMode((v as 'minutes' | 'time') ?? 'minutes')}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="minutes">Minutes from scheduled departure</SelectItem>
                <SelectItem value="time">New departure time</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {mode === 'minutes' ? (
            <div className="space-y-1.5">
              <Label htmlFor="delayMinutes">Delay minutes</Label>
              <Input
                id="delayMinutes"
                type="number"
                min={1}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="newDepartureTime">New departure time</Label>
              <Input
                id="newDepartureTime"
                type="datetime-local"
                value={newDepartureTime}
                onChange={(e) => setNewDepartureTime(e.target.value)}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="delayReason">Reason</Label>
            <Textarea
              id="delayReason"
              placeholder="e.g. Heavy traffic on route, waiting for connecting passengers…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={!canSubmit || mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Confirm delay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteTripButton({ tripId }: { tripId: string }) {
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => deleteTrip(tripId),
    onSuccess: () => {
      toast.success('Trip deleted');
      router.push('/trips');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete trip'),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" size="sm">Delete trip</Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this trip?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the trip and its stop sequence. This can only be done while the trip is still
            SCHEDULED.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="animate-spin" />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function InventoryPanel({ tripId }: { tripId: string }) {
  const queryClient = useQueryClient();
  const inventory = useQuery({ queryKey: ['inventory', tripId], queryFn: () => getTripInventory(tripId) });

  const releaseMutation = useMutation({
    mutationFn: (seatId: string) => releaseSeatHold(tripId, seatId),
    onSuccess: () => {
      toast.success('Seat hold released');
      queryClient.invalidateQueries({ queryKey: ['inventory', tripId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not release this hold'),
  });

  const inventoryColumns: ColumnDef<InventorySeat>[] = [
    { accessorKey: 'seatNumber', header: 'Seat' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'CONFIRMED' ? 'default' : 'secondary'}>{row.original.status}</Badge>,
    },
    {
      accessorKey: 'holdExpiresAt',
      header: 'Hold expires',
      cell: ({ row }) => (row.original.holdExpiresAt ? new Date(row.original.holdExpiresAt).toLocaleString() : '—'),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.expired ? (
          <Button
            size="sm"
            variant="outline"
            disabled={releaseMutation.isPending}
            onClick={() => releaseMutation.mutate(row.original.seatId)}
          >
            Release
          </Button>
        ) : null,
    },
  ];

  return (
    <DataTable
      columns={inventoryColumns}
      data={inventory.data ?? []}
      isLoading={inventory.isLoading}
      emptyMessage="No held or confirmed seats right now."
    />
  );
}

export default function TripDetailPage({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = use(params);
  const queryClient = useQueryClient();

  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => getTrip(tripId) });
  const stops = useQuery({ queryKey: ['stops'], queryFn: listStops });
  const crew = useQuery({ queryKey: ['crew'], queryFn: listCrew });
  const manifest = useQuery({ queryKey: ['manifest', tripId], queryFn: () => getManifest(tripId) });
  const occupancy = useQuery({ queryKey: ['occupancy', tripId], queryFn: () => getOccupancy(tripId) });

  const [fromStopId, setFromStopId] = useState('');
  const [toStopId, setToStopId] = useState('');
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');

  const seats = useQuery({
    queryKey: ['availability', tripId, fromStopId, toStopId],
    queryFn: () => getAvailability(tripId, fromStopId, toStopId),
    enabled: !!fromStopId && !!toStopId,
  });

  const stopName = (id: string) => stops.data?.find((s) => s.id === id)?.name ?? id.slice(0, 8);

  function refreshBookingState() {
    queryClient.invalidateQueries({ queryKey: ['availability', tripId, fromStopId, toStopId] });
    queryClient.invalidateQueries({ queryKey: ['manifest', tripId] });
    queryClient.invalidateQueries({ queryKey: ['occupancy', tripId] });
  }

  const assignMutation = useMutation({
    mutationFn: (vars: { field: 'driverId' | 'conductorId'; crewId: string }) => assignCrew(tripId, { [vars.field]: vars.crewId }),
    onSuccess: () => {
      toast.success('Crew assigned');
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    },
    onError: () => toast.error('Could not assign crew - they may have expired documents or the wrong role.'),
  });

  const statusMutation = useMutation({
    mutationFn: (status: string) => updateTripStatus(tripId, status),
    onSuccess: () => {
      toast.success('Trip status updated');
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    },
    onError: () => toast.error('Could not update trip status.'),
  });

  const bookMutation = useMutation({
    mutationFn: async () => {
      const held = await holdSeats(tripId, {
        fromStopId,
        toStopId,
        seatIds: selectedSeats,
        channel: 'COUNTER',
        passengerName,
        passengerPhone,
      });
      return confirmBooking(held.id, { passengerName, passengerPhone, paymentMethod: 'CASH' });
    },
    onSuccess: () => {
      toast.success('Booked and paid in cash');
      setSelectedSeats([]);
      setPassengerName('');
      setPassengerPhone('');
      refreshBookingState();
    },
    onError: () => toast.error('Counter booking failed - the seat may already be taken.'),
  });

  const boardMutation = useMutation({
    mutationFn: (ticketId: string) => boardTicket(tripId, ticketId),
    onSuccess: () => {
      toast.success('Passenger boarded');
      queryClient.invalidateQueries({ queryKey: ['manifest', tripId] });
    },
    onError: () => toast.error('Could not board ticket.'),
  });

  function toggleSeat(seatId: string) {
    setSelectedSeats((prev) => (prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]));
  }

  const manifestColumns: ColumnDef<ManifestEntry>[] = [
    { accessorKey: 'seatNumber', header: 'Seat' },
    { accessorKey: 'passengerName', header: 'Passenger' },
    { accessorKey: 'pnr', header: 'PNR' },
    {
      accessorKey: 'checkInCode',
      header: 'Check-in code',
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">{row.original.checkInCode ?? '—'}</span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={row.original.status === 'BOARDED' ? 'default' : 'secondary'}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.status === 'ISSUED' ? (
          <Button
            size="sm"
            variant="outline"
            disabled={boardMutation.isPending}
            onClick={() => boardMutation.mutate(row.original.ticketId)}
          >
            Board
          </Button>
        ) : null,
    },
  ];

  if (trip.isLoading || !trip.data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  const t = trip.data;
  const occ = occupancy.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.departureAtEthiopian}
        description={
          occ
            ? `${occ.confirmedSeats}/${occ.totalSeats} seats booked (${Math.round(occ.occupancyRate * 100)}%)`
            : undefined
        }
        action={
          <div className="flex items-center gap-2">
            <Badge variant={statusTone[t.status] ?? 'outline'} className={statusClassName[t.status]}>
              {t.status}
            </Badge>
            <Badge variant="outline">{t.tripType}</Badge>
            {!['DEPARTED', 'COMPLETED', 'CANCELLED'].includes(t.status) && <DelayTripDialog tripId={tripId} />}
            {(t.status === 'SCHEDULED' || t.status === 'BOARDING') && (
              <RescheduleTripDialog
                tripId={tripId}
                departureAt={t.departureAt}
                routeId={t.routeId}
                vehicleId={t.vehicleId}
                canChangeVehicleOrRoute={t.status === 'SCHEDULED'}
              />
            )}
            {t.status === 'SCHEDULED' && <DeleteTripButton tripId={tripId} />}
          </div>
        }
      />

      {(t.delayReason || t.actualDepartureTime || t.actualArrivalTime || t.cargoCapacityKg != null) && (
        <Card>
          <CardContent className="grid grid-cols-2 gap-4 pt-4 text-sm sm:grid-cols-4">
            {t.delayReason && (
              <div>
                <p className="text-xs text-muted-foreground">Delay reason</p>
                <p className="font-medium">{t.delayReason}</p>
              </div>
            )}
            {t.actualDepartureTime && (
              <div>
                <p className="text-xs text-muted-foreground">Actual departure</p>
                <p className="font-medium">{new Date(t.actualDepartureTime).toLocaleString()}</p>
              </div>
            )}
            {t.actualArrivalTime && (
              <div>
                <p className="text-xs text-muted-foreground">Actual arrival</p>
                <p className="font-medium">{new Date(t.actualArrivalTime).toLocaleString()}</p>
              </div>
            )}
            {t.cargoCapacityKg != null && (
              <div>
                <p className="text-xs text-muted-foreground">Cargo capacity</p>
                <p className="font-medium">{t.cargoCapacityKg} kg</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {(NEXT_STATUS[t.status] ?? []).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(NEXT_STATUS[t.status] ?? []).map((s) => (
            <Button key={s} variant="outline" size="sm" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate(s)}>
              Mark {s}
            </Button>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Crew</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-6">
          <div className="space-y-1.5">
            <Label>Driver {t.driverId && <span className="text-muted-foreground">(assigned)</span>}</Label>
            <Select onValueChange={(v: string | null) => v && assignMutation.mutate({ field: 'driverId', crewId: v })}>
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Assign driver…" />
              </SelectTrigger>
              <SelectContent>
                {crew.data?.filter((c) => c.role === 'DRIVER').map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Conductor {t.conductorId && <span className="text-muted-foreground">(assigned)</span>}</Label>
            <Select onValueChange={(v: string | null) => v && assignMutation.mutate({ field: 'conductorId', crewId: v })}>
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Assign conductor…" />
              </SelectTrigger>
              <SelectContent>
                {crew.data?.filter((c) => c.role === 'CONDUCTOR').map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Counter booking</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Select value={fromStopId} onValueChange={(v) => setFromStopId(v ?? '')}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="From…" />
              </SelectTrigger>
              <SelectContent>
                {t.tripStops.map((ts) => (
                  <SelectItem key={ts.stopId} value={ts.stopId}>
                    {stopName(ts.stopId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={toStopId} onValueChange={(v) => setToStopId(v ?? '')}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="To…" />
              </SelectTrigger>
              <SelectContent>
                {t.tripStops.map((ts) => (
                  <SelectItem key={ts.stopId} value={ts.stopId}>
                    {stopName(ts.stopId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {seats.isLoading && fromStopId && toStopId && <Loader2 className="size-4 animate-spin text-muted-foreground" />}

          {!!seats.data?.length && (
            <>
              <div className="grid grid-cols-8 gap-2 sm:grid-cols-10">
                {seats.data.map((s) => (
                  <button
                    key={s.seatId}
                    type="button"
                    disabled={!s.available}
                    onClick={() => toggleSeat(s.seatId)}
                    className={cn(
                      'rounded-md border px-2 py-2 text-sm transition-colors',
                      !s.available
                        ? 'cursor-not-allowed border-border bg-muted text-muted-foreground'
                        : selectedSeats.includes(s.seatId)
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border hover:bg-muted',
                    )}
                  >
                    {s.seatNumber}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  bookMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="passengerName">Passenger name</Label>
                  <Input id="passengerName" required value={passengerName} onChange={(e) => setPassengerName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="passengerPhone">Phone</Label>
                  <Input id="passengerPhone" value={passengerPhone} onChange={(e) => setPassengerPhone(e.target.value)} />
                </div>
                <Button type="submit" disabled={selectedSeats.length === 0 || bookMutation.isPending}>
                  {bookMutation.isPending && <Loader2 className="animate-spin" />}
                  Book &amp; take cash
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <Tabs defaultValue="manifest">
            <TabsList>
              <TabsTrigger value="manifest">Manifest</TabsTrigger>
              <TabsTrigger value="inventory">Inventory</TabsTrigger>
            </TabsList>
            <TabsContent value="manifest" className="pt-4">
              <DataTable
                columns={manifestColumns}
                data={manifest.data ?? []}
                isLoading={manifest.isLoading}
                emptyMessage="No passengers yet."
              />
            </TabsContent>
            <TabsContent value="inventory" className="pt-4">
              <InventoryPanel tripId={tripId} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
