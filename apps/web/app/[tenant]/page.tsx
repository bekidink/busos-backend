'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronRight, Loader2, MapPin, Search, Tag } from 'lucide-react';
import { useGuestSession } from './session';
import {
  listActivePromoCodes,
  listAllTrips,
  listRoutes,
  listStops,
  searchTrips,
  type PromoDeal,
  type RouteSummary,
  type Stop,
  type TripSearchResult,
  type TripSummary,
} from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type SortKey = 'departure_asc' | 'departure_desc' | 'price_asc' | 'price_desc';
type TimeBucket = 'early' | 'morning' | 'afternoon' | 'evening';

const TIME_BUCKETS: { key: TimeBucket; label: string; inRange: (hour: number) => boolean }[] = [
  { key: 'early', label: 'Early (12am-6am)', inRange: (h) => h < 6 },
  { key: 'morning', label: 'Morning (6am-12pm)', inRange: (h) => h >= 6 && h < 12 },
  { key: 'afternoon', label: 'Afternoon (12pm-6pm)', inRange: (h) => h >= 12 && h < 18 },
  { key: 'evening', label: 'Evening (6pm-12am)', inRange: (h) => h >= 18 },
];

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'departure_asc', label: 'Departure: earliest first' },
  { key: 'departure_desc', label: 'Departure: latest first' },
  { key: 'price_asc', label: 'Price: low to high' },
  { key: 'price_desc', label: 'Price: high to low' },
];

const searchSchema = z
  .object({
    fromStopId: z.string().min(1, 'Pick an origin'),
    toStopId: z.string().min(1, 'Pick a destination'),
    date: z.string().optional(),
  })
  .refine((v) => v.fromStopId !== v.toStopId, { message: 'Origin and destination must differ', path: ['toStopId'] });
type SearchForm = z.infer<typeof searchSchema>;

function routeEndpoints(route: RouteSummary): { fromStopId: string; toStopId: string } | null {
  if (route.stops.length < 2) return null;
  const sorted = [...route.stops].sort((a, b) => a.sequence - b.sequence);
  return { fromStopId: sorted[0]!.stopId, toStopId: sorted[sorted.length - 1]!.stopId };
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** A horizontally-scrolling row of fixed-width cards, Airbnb's signature "carousel section" pattern. */
function Carousel({ children }: { children: React.ReactNode }) {
  return <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">{children}</div>;
}

export default function HomePage({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = use(params);
  const { token, tenant: tenantInfo } = useGuestSession();

  const [stops, setStops] = useState<Stop[]>([]);
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [deals, setDeals] = useState<PromoDeal[]>([]);
  const [upcoming, setUpcoming] = useState<TripSummary[]>([]);

  const [results, setResults] = useState<TripSearchResult[] | null>(null);
  const [lastSearch, setLastSearch] = useState<{ fromStopId: string; toStopId: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters/sort applied client-side on top of the fetched result set.
  const [sortBy, setSortBy] = useState<SortKey>('departure_asc');
  const [routeQuery, setRouteQuery] = useState('');
  const [timeBuckets, setTimeBuckets] = useState<Set<TimeBucket>>(new Set());
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  const { control, handleSubmit, setValue } = useForm<SearchForm>({
    resolver: zodResolver(searchSchema),
    defaultValues: { fromStopId: '', toStopId: '', date: '' },
  });

  useEffect(() => {
    listStops(token).then(setStops).catch(() => setStops([]));
    listRoutes(token).then(setRoutes).catch(() => setRoutes([]));
    listActivePromoCodes(token).then(setDeals).catch(() => setDeals([]));
    listAllTrips(token).then(setUpcoming).catch(() => setUpcoming([]));
  }, [token]);

  const stopName = (id: string) => stops.find((s) => s.id === id)?.name ?? '';
  const routeName = (routeId: string) => routes.find((r) => r.id === routeId)?.name ?? 'Trip';

  const upcomingTrips = useMemo(() => {
    const now = Date.now();
    return upcoming
      .filter((t) => (t.status === 'SCHEDULED' || t.status === 'BOARDING') && new Date(t.departureAt).getTime() > now)
      .sort((a, b) => a.departureAt.localeCompare(b.departureAt))
      .slice(0, 8);
  }, [upcoming]);

  async function runSearch(from: string, to: string, onDate?: string) {
    setError(null);
    setSearching(true);
    setResults(null);
    resetFilters();
    try {
      const trips = await searchTrips(token, from, to, onDate || undefined);
      setResults(trips);
      setLastSearch({ fromStopId: from, toStopId: to });
      window.scrollTo({ top: document.getElementById('search-results-anchor')?.offsetTop ?? 0, behavior: 'smooth' });
    } catch {
      setError('Something went wrong searching for trips. Please try again.');
    } finally {
      setSearching(false);
    }
  }

  function onSearch(values: SearchForm) {
    runSearch(values.fromStopId, values.toStopId, values.date);
  }

  function onPickRoute(route: RouteSummary) {
    const endpoints = routeEndpoints(route);
    if (!endpoints) return;
    setValue('fromStopId', endpoints.fromStopId);
    setValue('toStopId', endpoints.toStopId);
    runSearch(endpoints.fromStopId, endpoints.toStopId);
  }

  function resetFilters() {
    setSortBy('departure_asc');
    setRouteQuery('');
    setTimeBuckets(new Set());
    setMinPrice('');
    setMaxPrice('');
  }

  function toggleTimeBucket(key: TimeBucket) {
    setTimeBuckets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function copyCode(code: string) {
    navigator.clipboard?.writeText(code).catch(() => undefined);
  }

  const priceBounds = useMemo(() => {
    if (!results || results.length === 0) return null;
    const cents = results.map((r) => r.basePriceCents);
    return { min: Math.min(...cents), max: Math.max(...cents) };
  }, [results]);

  const filteredResults = useMemo(() => {
    if (!results) return [];
    const minCents = minPrice ? Number(minPrice) * 100 : null;
    const maxCents = maxPrice ? Number(maxPrice) * 100 : null;

    const filtered = results.filter((t) => {
      if (routeQuery && !t.routeName.toLowerCase().includes(routeQuery.toLowerCase())) return false;
      if (minCents !== null && t.basePriceCents < minCents) return false;
      if (maxCents !== null && t.basePriceCents > maxCents) return false;
      if (timeBuckets.size > 0) {
        const hour = new Date(t.departureAt).getHours();
        const matchesBucket = TIME_BUCKETS.some((b) => timeBuckets.has(b.key) && b.inRange(hour));
        if (!matchesBucket) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'departure_asc':
          return a.departureAt.localeCompare(b.departureAt);
        case 'departure_desc':
          return b.departureAt.localeCompare(a.departureAt);
        case 'price_asc':
          return a.basePriceCents - b.basePriceCents;
        case 'price_desc':
          return b.basePriceCents - a.basePriceCents;
      }
    });
  }, [results, routeQuery, minPrice, maxPrice, timeBuckets, sortBy]);

  const filtersActive = routeQuery !== '' || minPrice !== '' || maxPrice !== '' || timeBuckets.size > 0;

  return (
    <main>
      {/* Hero - clean and light, Airbnb-style: the search pill is the centerpiece, not a color banner */}
      <section className="border-b border-border bg-background px-4 pb-10 pt-12 sm:pt-16">
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="animate-fade-in-up text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
            Where to, with <span className="text-primary">{tenantInfo.name}</span>?
          </h1>
          <p className="animate-fade-in-up mt-3 text-muted-foreground sm:text-lg">Search routes, compare times and fares, and book in minutes.</p>
        </div>

        {/* Segmented pill search bar */}
        <form onSubmit={handleSubmit(onSearch)} className="animate-fade-in-up relative mx-auto mt-8 max-w-3xl">
          <div className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card shadow-[0_2px_8px_rgba(0,0,0,0.08)] sm:flex-row sm:divide-x sm:divide-y-0">
            <Controller
              control={control}
              name="fromStopId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger className="h-auto w-full flex-1 rounded-none border-none bg-transparent px-6 py-3 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 sm:rounded-l-3xl">
                    <div className="flex flex-col items-start gap-0 text-left">
                      <span className="text-xs font-semibold text-foreground">From</span>
                      <SelectValue placeholder="Where from?" className="text-sm text-muted-foreground data-placeholder:text-muted-foreground" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    {stops.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <Controller
              control={control}
              name="toStopId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger className="h-auto w-full flex-1 rounded-none border-none bg-transparent px-6 py-3 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0">
                    <div className="flex flex-col items-start gap-0 text-left">
                      <span className="text-xs font-semibold text-foreground">To</span>
                      <SelectValue placeholder="Where to?" className="text-sm text-muted-foreground data-placeholder:text-muted-foreground" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    {stops.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <Controller
              control={control}
              name="date"
              render={({ field }) => (
                <div className="flex flex-1 flex-col gap-0 px-6 py-3 sm:rounded-r-3xl">
                  <span className="text-xs font-semibold text-foreground">Date</span>
                  <Input
                    type="date"
                    className="h-auto border-none bg-transparent p-0 text-sm text-muted-foreground shadow-none focus-visible:ring-0"
                    {...field}
                  />
                </div>
              )}
            />
          </div>
          <Button
            type="submit"
            disabled={searching}
            size="icon-lg"
            className="absolute -bottom-5 right-4 h-12 w-12 rounded-full shadow-lg sm:right-3 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
          >
            {searching ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
          </Button>
        </form>

        {/* Quick route picks, Airbnb's category-tab pattern */}
        {routes.length > 0 && (
          <div className="no-scrollbar animate-fade-in-up mx-auto mt-10 flex max-w-4xl gap-2 overflow-x-auto px-4">
            {routes.slice(0, 8).map((r) => (
              <button
                key={r.id}
                onClick={() => onPickRoute(r)}
                className="flex-shrink-0 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-foreground/40"
              >
                {r.name}
              </button>
            ))}
          </div>
        )}
      </section>

      <div id="search-results-anchor" className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:pt-10">
        {error && <p className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

        {results ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-[220px_1fr]">
            {/* Filters */}
            <Card className="h-fit space-y-5 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-foreground">Filters</h2>
                {filtersActive && (
                  <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={resetFilters}>
                    Clear
                  </Button>
                )}
              </div>

              <div>
                <Label className="mb-1.5">Route name</Label>
                <Input value={routeQuery} onChange={(e) => setRouteQuery(e.target.value)} placeholder="e.g. Addis - Bahir Dar" className="h-9 text-sm" />
              </div>

              <div>
                <Label className="mb-1.5">
                  Price range {priceBounds && `(${(priceBounds.min / 100).toFixed(0)}-${(priceBounds.max / 100).toFixed(0)})`}
                </Label>
                <div className="flex gap-2">
                  <Input type="number" min={0} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Min" className="h-9 text-sm" />
                  <Input type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Max" className="h-9 text-sm" />
                </div>
              </div>

              <div>
                <Label className="mb-1.5">Departure time</Label>
                <div className="space-y-2">
                  {TIME_BUCKETS.map((b) => (
                    <label key={b.key} className="flex items-center gap-2 text-sm text-foreground">
                      <Checkbox checked={timeBuckets.has(b.key)} onCheckedChange={() => toggleTimeBucket(b.key)} />
                      {b.label}
                    </label>
                  ))}
                </div>
              </div>
            </Card>

            {/* Results */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{filteredResults.length}</span> of {results.length} trip(s)
                </p>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SORT_OPTIONS.map((o) => (
                      <SelectItem key={o.key} value={o.key}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {results.length === 0 && <p className="rounded-lg bg-muted px-4 py-6 text-center text-muted-foreground">No trips found for that search.</p>}
              {results.length > 0 && filteredResults.length === 0 && (
                <p className="rounded-lg bg-muted px-4 py-6 text-center text-muted-foreground">No trips match your filters.</p>
              )}

              {filteredResults.map((t) => (
                <Link key={t.tripId} href={`/${tenant}/trip/${t.tripId}?fromStopId=${lastSearch?.fromStopId}&toStopId=${lastSearch?.toStopId}`}>
                  <Card className="flex-row items-center justify-between p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md">
                    <div>
                      <p className="font-semibold text-foreground">{t.routeName}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {fmtDate(t.departureAt)} at {fmtTime(t.departureAt)} <span className="text-muted-foreground/50">·</span> {t.departureAtEthiopian}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className="text-lg font-bold text-foreground">
                        {(t.basePriceCents / 100).toFixed(0)} <span className="text-sm font-medium text-muted-foreground">{t.currency}</span>
                      </p>
                      <ChevronRight className="h-4 w-4 text-muted-foreground/40" />
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-12">
            {/* Deals */}
            {deals.length > 0 && (
              <section id="deals">
                <h2 className="mb-4 text-xl font-semibold text-foreground">Current deals</h2>
                <Carousel>
                  {deals.map((d) => (
                    <button
                      key={d.code}
                      onClick={() => copyCode(d.code)}
                      title="Click to copy code"
                      className="group relative w-[230px] flex-shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5 p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-all hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <Tag className="absolute -right-2 -top-2 h-16 w-16 text-primary/15" />
                      <p className="relative flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                        <Tag className="h-3.5 w-3.5" /> Promo code
                      </p>
                      <p className="relative mt-1.5 text-2xl font-bold text-foreground">
                        {d.discountBps > 0 ? `${d.discountBps / 100}% off` : `${(d.discountCents / 100).toFixed(0)} off`}
                      </p>
                      <Badge className="relative mt-3 font-mono tracking-wide group-hover:opacity-90">{d.code}</Badge>
                    </button>
                  ))}
                </Carousel>
              </section>
            )}

            {/* Popular routes */}
            {routes.length > 0 && (
              <section id="routes">
                <h2 className="mb-4 text-xl font-semibold text-foreground">Popular routes</h2>
                <Carousel>
                  {routes.map((r) => {
                    const endpoints = routeEndpoints(r);
                    return (
                      <button
                        key={r.id}
                        disabled={!endpoints}
                        onClick={() => onPickRoute(r)}
                        className={cn(
                          'w-[220px] flex-shrink-0 rounded-2xl bg-card p-5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-all duration-150',
                          'hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50 disabled:hover:translate-y-0',
                        )}
                      >
                        <div className="mb-4 flex h-24 items-center justify-center rounded-xl bg-primary/10">
                          <MapPin className="h-8 w-8 text-primary" />
                        </div>
                        <p className="font-semibold text-foreground">{r.name}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {endpoints ? `${stopName(endpoints.fromStopId)} -> ${stopName(endpoints.toStopId)}` : `${r.stops.length} stops`}
                        </p>
                      </button>
                    );
                  })}
                </Carousel>
              </section>
            )}

            {/* Upcoming trips */}
            {upcomingTrips.length > 0 && (
              <section id="upcoming">
                <h2 className="mb-4 text-xl font-semibold text-foreground">Leaving soon</h2>
                <Carousel>
                  {upcomingTrips.map((t) => {
                    const route = routes.find((r) => r.id === t.routeId);
                    const endpoints = route ? routeEndpoints(route) : null;
                    return (
                      <Link
                        key={t.id}
                        href={endpoints ? `/${tenant}/trip/${t.id}?fromStopId=${endpoints.fromStopId}&toStopId=${endpoints.toStopId}` : '#'}
                        className="w-[250px] flex-shrink-0"
                      >
                        <Card className="h-full p-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md">
                          <Badge variant="secondary" className="w-fit">
                            {t.status}
                          </Badge>
                          <p className="mt-2 font-semibold text-foreground">{routeName(t.routeId)}</p>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {fmtDate(t.departureAt)} at {fmtTime(t.departureAt)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{t.departureAtEthiopian}</p>
                          <p className="mt-3 text-lg font-bold text-foreground">
                            {(t.basePriceCents / 100).toFixed(0)} <span className="text-sm font-medium text-muted-foreground">{t.currency}</span>
                          </p>
                        </Card>
                      </Link>
                    );
                  })}
                </Carousel>
              </section>
            )}

            {deals.length === 0 && routes.length === 0 && upcomingTrips.length === 0 && (
              <p className="rounded-lg bg-muted px-4 py-10 text-center text-muted-foreground">No routes or trips published yet.</p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
