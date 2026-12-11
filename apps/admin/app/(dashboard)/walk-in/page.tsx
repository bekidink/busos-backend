'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import {
  confirmBooking,
  getAvailability,
  getBookingDetail,
  getTrip,
  holdSeats,
  listRoutes,
  listStops,
  listTrips,
  type Booking,
  type Payment,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type BookingDetail = Booking & { payments: Payment[] };

function money(cents: number, currency = 'ETB') {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

export default function WalkInBookingPage() {
  const queryClient = useQueryClient();

  const [routeId, setRouteId] = useState('');
  const [tripId, setTripId] = useState('');
  const [fromStopId, setFromStopId] = useState('');
  const [toStopId, setToStopId] = useState('');
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [printBooking, setPrintBooking] = useState<BookingDetail | null>(null);
  const [printMeta, setPrintMeta] = useState<{ routeName: string; departure: string; from: string; to: string } | null>(null);

  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  const stops = useQuery({ queryKey: ['stops'], queryFn: listStops });
  const trips = useQuery({
    queryKey: ['trips', routeId],
    queryFn: () => listTrips({ routeId, status: 'SCHEDULED' }),
    enabled: !!routeId,
  });
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => getTrip(tripId), enabled: !!tripId });

  const seats = useQuery({
    queryKey: ['availability', tripId, fromStopId, toStopId],
    queryFn: () => getAvailability(tripId, fromStopId, toStopId),
    enabled: !!tripId && !!fromStopId && !!toStopId,
  });

  const stopName = (id: string) => stops.data?.find((s) => s.id === id)?.name ?? id.slice(0, 8);

  function resetAfterBooking() {
    setSelectedSeats([]);
    setPassengerName('');
    setPassengerPhone('');
    queryClient.invalidateQueries({ queryKey: ['availability', tripId, fromStopId, toStopId] });
  }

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
      await confirmBooking(held.id, { passengerName, passengerPhone, paymentMethod: 'CASH' });
      return getBookingDetail(held.id);
    },
    onSuccess: (booking) => {
      toast.success('Booked and paid in cash');
      setPrintBooking(booking);
      setPrintMeta({
        routeName: routes.data?.find((r) => r.id === routeId)?.name ?? 'Route',
        departure: trip.data ? new Date(trip.data.departureAt).toLocaleString() : '',
        from: stopName(fromStopId),
        to: stopName(toStopId),
      });
      setPrintOpen(true);
      resetAfterBooking();
    },
    onError: () => toast.error('Booking failed - the seat may already be taken.'),
  });

  function toggleSeat(seatId: string) {
    setSelectedSeats((prev) => (prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]));
  }

  function selectRoute(id: string) {
    setRouteId(id);
    setTripId('');
    setFromStopId('');
    setToStopId('');
    setSelectedSeats([]);
  }

  function selectTrip(id: string) {
    setTripId(id);
    setFromStopId('');
    setToStopId('');
    setSelectedSeats([]);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Walk-in booking" description="Book a counter customer onto any upcoming trip, paid in cash." />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Pick a trip</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <div className="w-56 space-y-1.5">
            <Label>Route</Label>
            <Select value={routeId} onValueChange={(v) => selectRoute(v ?? '')}>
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
          </div>
          <div className="w-64 space-y-1.5">
            <Label>Trip</Label>
            <Select value={tripId} onValueChange={(v) => selectTrip(v ?? '')} disabled={!routeId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={routeId ? 'Select a trip' : 'Pick a route first'} />
              </SelectTrigger>
              <SelectContent>
                {trips.data?.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {new Date(t.departureAt).toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {trip.data && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Pick seats</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Select value={fromStopId} onValueChange={(v) => setFromStopId(v ?? '')}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="From…" />
                </SelectTrigger>
                <SelectContent>
                  {trip.data.tripStops.map((ts) => (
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
                  {trip.data.tripStops.map((ts) => (
                    <SelectItem key={ts.stopId} value={ts.stopId}>
                      {stopName(ts.stopId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {seats.isLoading && fromStopId && toStopId && <Loader2 className="size-4 animate-spin text-muted-foreground" />}

            {!!seats.data?.length && (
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
            )}
          </CardContent>
        </Card>
      )}

      {selectedSeats.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Passenger details</CardTitle>
          </CardHeader>
          <CardContent>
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
              <Button type="submit" disabled={bookMutation.isPending}>
                {bookMutation.isPending && <Loader2 className="animate-spin" />}
                Book &amp; take cash
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Dialog open={printOpen} onOpenChange={setPrintOpen}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          {printBooking && printMeta && (
            <div id="walkin-print-ticket" className="space-y-4">
              <style>{`
                @media print {
                  body * { visibility: hidden; }
                  #walkin-print-ticket, #walkin-print-ticket * { visibility: visible; }
                  [data-slot="dialog-content"] {
                    position: static !important;
                    transform: none !important;
                    box-shadow: none !important;
                    inset: auto !important;
                  }
                  #walkin-print-ticket {
                    position: fixed;
                    inset: 0;
                    margin: 0;
                    padding: 24px;
                  }
                }
              `}</style>
              <DialogHeader className="print:hidden">
                <DialogTitle>Booking confirmed</DialogTitle>
              </DialogHeader>

              <div className="space-y-1 text-center">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Bus ticket</p>
                <p className="text-lg font-semibold">{printMeta.routeName}</p>
                <p className="text-sm text-muted-foreground">{printMeta.departure}</p>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border border-border p-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Passenger</p>
                  <p className="font-medium">{printBooking.passengerName}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">PNR</p>
                  <p className="font-mono font-medium">{printBooking.pnr}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">From → To</p>
                  <p className="font-medium">
                    {printMeta.from} → {printMeta.to}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total paid</p>
                  <p className="font-medium">{money(printBooking.totalAmountCents, printBooking.currency)}</p>
                </div>
              </div>

              <div className="space-y-2">
                {printBooking.tickets.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-3 text-sm">
                    <div>
                      <p className="font-medium">Seat {t.seatNumber}</p>
                      <p className="text-xs text-muted-foreground">{money(t.fareAmountCents, printBooking.currency)}</p>
                    </div>
                    <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-md border border-dashed border-border p-1 text-center">
                      <span className="break-all font-mono text-[9px] leading-tight">{t.checkInCode ?? '—'}</span>
                    </div>
                  </div>
                ))}
              </div>

              <DialogFooter className="print:hidden">
                <Button variant="outline" onClick={() => setPrintOpen(false)}>
                  Close
                </Button>
                <Button onClick={() => window.print()}>
                  <Printer /> Print ticket
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
