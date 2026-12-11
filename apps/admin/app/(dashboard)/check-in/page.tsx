'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Loader2, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  ApiError,
  boardTicket,
  checkIn,
  getDistrict,
  getManifest,
  listDistricts,
  listRoutes,
  listTrips,
  listVehicles,
  lookupCheckIn,
  type CheckInLookupResult,
  type ManifestEntry,
  type Vehicle,
} from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { DataTable } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.body.error.message : fallback;
}

function todayYMD() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A camera-based QR scanner could feed the same `code` input below instead of manual typing -
// out of scope here, this is PIN/code entry only.
export default function CheckInPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayYMD());
  const [vehicleId, setVehicleId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [tripId, setTripId] = useState('');
  const [manifestSearch, setManifestSearch] = useState('');

  const [code, setCode] = useState('');
  const [result, setResult] = useState<CheckInLookupResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [boarded, setBoarded] = useState(false);

  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: listVehicles });
  const districts = useQuery({ queryKey: ['districts'], queryFn: () => listDistricts() });
  const routes = useQuery({ queryKey: ['routes'], queryFn: listRoutes });
  // District filtering isn't directly supported by GET /trips (no route->stop->district join on
  // that endpoint) - this joins client-side: a district's own stop ids (from its detail), matched
  // against which routes visit any of those stops, then against each trip's routeId.
  const districtDetail = useQuery({
    queryKey: ['district', districtId],
    queryFn: () => getDistrict(districtId),
    enabled: !!districtId,
  });

  const trips = useQuery({
    queryKey: ['trips', date, vehicleId],
    queryFn: () => listTrips({ ...(date ? { date } : {}), ...(vehicleId ? { vehicleId } : {}) }),
  });

  const filteredTrips = useMemo(() => {
    if (!districtId || !districtDetail.data || !routes.data) return trips.data ?? [];
    const stopIds = new Set(districtDetail.data.stops.map((s) => s.id));
    const routeIdsInDistrict = new Set(
      routes.data.filter((r) => r.stops.some((rs) => stopIds.has(rs.stopId))).map((r) => r.id),
    );
    return (trips.data ?? []).filter((t) => routeIdsInDistrict.has(t.routeId));
  }, [trips.data, districtId, districtDetail.data, routes.data]);

  const vehiclePlate = (id: string) => vehicles.data?.find((v) => v.id === id)?.plateNumber ?? id.slice(0, 8);

  function resetLookup() {
    setResult(null);
    setNotFound(false);
    setBoarded(false);
  }

  function selectTrip(id: string) {
    setTripId(id);
    setManifestSearch('');
    resetLookup();
  }

  const manifest = useQuery({ queryKey: ['manifest', tripId], queryFn: () => getManifest(tripId), enabled: !!tripId });

  const filteredManifest = useMemo(() => {
    const q = manifestSearch.trim().toLowerCase();
    if (!q) return manifest.data ?? [];
    return (manifest.data ?? []).filter(
      (m) =>
        m.passengerName.toLowerCase().includes(q) ||
        m.pnr.toLowerCase().includes(q) ||
        m.seatNumber.toLowerCase().includes(q) ||
        (m.checkInCode ?? '').toLowerCase().includes(q),
    );
  }, [manifest.data, manifestSearch]);

  const lookupMutation = useMutation({
    mutationFn: () => lookupCheckIn(tripId, code.trim().toUpperCase()),
    onSuccess: (data) => {
      setResult(data);
      setNotFound(false);
      setBoarded(false);
    },
    onError: () => {
      setResult(null);
      setNotFound(true);
      setBoarded(false);
    },
  });

  const checkInMutation = useMutation({
    mutationFn: () => checkIn(tripId, code.trim().toUpperCase()),
    onSuccess: (data) => {
      setResult(data);
      setNotFound(false);
      setBoarded(true);
      setCode('');
      queryClient.invalidateQueries({ queryKey: ['manifest', tripId] });
    },
    onError: () => {
      setResult(null);
      setNotFound(true);
      setBoarded(false);
    },
  });

  const boardMutation = useMutation({
    mutationFn: (ticketId: string) => boardTicket(tripId, ticketId),
    onSuccess: () => {
      toast.success('Passenger boarded');
      queryClient.invalidateQueries({ queryKey: ['manifest', tripId] });
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not board ticket.')),
  });

  const manifestColumns: ColumnDef<ManifestEntry>[] = [
    { accessorKey: 'seatNumber', header: 'Seat' },
    { accessorKey: 'passengerName', header: 'Passenger' },
    { accessorKey: 'pnr', header: 'PNR' },
    {
      accessorKey: 'checkInCode',
      header: 'Check-in code',
      cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.checkInCode ?? '—'}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'BOARDED' ? 'default' : 'secondary'}>
          {row.original.status === 'BOARDED' ? 'Checked in' : row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.status === 'ISSUED' ? (
          <Button size="sm" variant="outline" disabled={boardMutation.isPending} onClick={() => boardMutation.mutate(row.original.ticketId)}>
            Check in
          </Button>
        ) : null,
    },
  ];

  const selectedTrip = trips.data?.find((t) => t.id === tripId);

  return (
    <div className="space-y-6">
      <PageHeader title="Check-in" description="Filter today's departures, find a passenger, and board them." />

      <div className="flex flex-wrap gap-3">
        <div className="w-44 space-y-1.5">
          <Label htmlFor="date">Date</Label>
          <Input
            id="date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              selectTrip('');
            }}
          />
        </div>
        <div className="w-56 space-y-1.5">
          <Label>Vehicle</Label>
          <Select
            value={vehicleId || 'all'}
            onValueChange={(v) => {
              setVehicleId(v === 'all' ? '' : (v ?? ''));
              selectTrip('');
            }}
          >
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
        <div className="w-56 space-y-1.5">
          <Label>District (nice-to-have)</Label>
          <Select
            value={districtId || 'all'}
            onValueChange={(v) => {
              setDistrictId(v === 'all' ? '' : (v ?? ''));
              selectTrip('');
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All districts" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All districts</SelectItem>
              {districts.data?.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Departures</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {trips.isLoading || (!!districtId && districtDetail.isLoading) ? (
            <div className="flex justify-center py-6 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : filteredTrips.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No trips match these filters.</p>
          ) : (
            <div className="divide-y divide-border">
              {filteredTrips.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTrip(t.id)}
                  className={`flex w-full items-center justify-between gap-4 px-2 py-3 text-left text-sm transition-colors hover:bg-muted ${
                    tripId === t.id ? 'bg-muted' : ''
                  }`}
                >
                  <div>
                    <p className="font-medium">{new Date(t.departureAt).toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">{t.departureAtEthiopian}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{vehiclePlate(t.vehicleId)}</Badge>
                    <Badge variant={t.status === 'DELAYED' ? 'destructive' : 'secondary'}>{t.status}</Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {tripId && (
        <>
          <Card className="max-w-lg">
            <CardHeader>
              <CardTitle className="text-base">Quick check-in (PIN / QR code)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="code">Check-in code</Label>
                <Input
                  id="code"
                  autoFocus
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    resetLookup();
                  }}
                  placeholder="e.g. UV83LB"
                  className="font-mono uppercase tracking-widest"
                />
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={!code || lookupMutation.isPending}
                  onClick={() => lookupMutation.mutate()}
                >
                  {lookupMutation.isPending ? <Loader2 className="animate-spin" /> : <Search />}
                  Look up
                </Button>
                <Button className="flex-1" disabled={!code || checkInMutation.isPending} onClick={() => checkInMutation.mutate()}>
                  {checkInMutation.isPending && <Loader2 className="animate-spin" />}
                  Check in
                </Button>
              </div>

              {result && (
                <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-4">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-medium">
                      Seat {result.seatNumber} · {result.passengerName}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      PNR {result.pnr} · {boarded ? 'Checked in' : `Status: ${result.status}`}
                    </p>
                  </div>
                </div>
              )}

              {notFound && (
                <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                  <XCircle className="size-5 shrink-0 text-destructive" />
                  <p className="font-medium text-destructive">Code not found for this trip.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Passengers{selectedTrip ? ` · ${new Date(selectedTrip.departureAt).toLocaleString()}` : ''}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                placeholder="Search by name, seat, PNR or code…"
                value={manifestSearch}
                onChange={(e) => setManifestSearch(e.target.value)}
                className="max-w-sm"
              />
              <DataTable
                columns={manifestColumns}
                data={filteredManifest}
                isLoading={manifest.isLoading}
                emptyMessage="No passengers match."
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
