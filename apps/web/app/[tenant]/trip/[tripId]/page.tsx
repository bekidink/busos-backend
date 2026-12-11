'use client';

import { use, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronRight, Loader2 } from 'lucide-react';
import { useGuestSession } from '../../session';
import { confirmBooking, getAvailability, getQuote, getTrip, holdSeats, type Quote, type SeatAvailability } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Step = 'seats' | 'checkout' | 'paying';

const STEPS: { key: Step; label: string }[] = [
  { key: 'seats', label: 'Seats' },
  { key: 'checkout', label: 'Details & payment' },
  { key: 'paying', label: 'Confirm' },
];

const checkoutSchema = z.object({
  passengerName: z.string().trim().min(2, 'Enter the passenger name'),
  passengerPhone: z.string().trim().min(7, 'Enter a valid phone number'),
  promoCode: z.string().trim().optional(),
  paymentMethod: z.enum(['CASH', 'TELEBIRR', 'CARD']),
});
type CheckoutForm = z.infer<typeof checkoutSchema>;

/** No row/column geometry comes from the API, so seats are chunked into a conventional 2-aisle-2 layout for display only. */
function chunkIntoRows<T>(items: T[], perRow = 4): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
  return rows;
}

export default function TripPage({ params }: { params: Promise<{ tenant: string; tripId: string }> }) {
  const { tenant, tripId } = use(params);
  const searchParams = useSearchParams();
  const fromStopId = searchParams.get('fromStopId') ?? '';
  const toStopId = searchParams.get('toStopId') ?? '';
  const { token } = useGuestSession();
  const router = useRouter();

  const [trip, setTrip] = useState<{ routeId: string; basePriceCents: number; currency: string; departureAtEthiopian: string } | null>(null);
  const [seats, setSeats] = useState<SeatAvailability[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [step, setStep] = useState<Step>('seats');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { passengerName: '', passengerPhone: '', promoCode: '', paymentMethod: 'TELEBIRR' },
  });
  const promoCode = watch('promoCode');
  const paymentMethod = watch('paymentMethod');

  useEffect(() => {
    getTrip(token, tripId).then(setTrip).catch(() => setError('Could not load this trip.'));
    getAvailability(token, tripId, fromStopId, toStopId)
      .then(setSeats)
      .catch(() => setError('Could not load seat availability.'));
  }, [token, tripId, fromStopId, toStopId]);

  useEffect(() => {
    if (!trip || selected.length === 0) {
      setQuote(null);
      return;
    }
    getQuote(token, {
      routeId: trip.routeId,
      fromStopId,
      toStopId,
      seatCount: selected.length,
      fallbackFareCentsPerSeat: trip.basePriceCents,
      promoCode: promoCode || undefined,
    })
      .then(setQuote)
      .catch(() => setQuote({ amountCents: selected.length * (trip?.basePriceCents ?? 0), currency: trip?.currency ?? 'ETB', breakdown: {} }));
  }, [trip, selected, promoCode, token, fromStopId, toStopId]);

  function toggleSeat(seatId: string) {
    setSelected((prev) => (prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]));
  }

  function selectedSeatNumbers() {
    return seats.filter((s) => selected.includes(s.seatId)).map((s) => s.seatNumber);
  }

  async function onBookNow(values: CheckoutForm) {
    setError(null);
    setStep('paying');
    try {
      const held = await holdSeats(token, tripId, {
        fromStopId,
        toStopId,
        seatIds: selected,
        channel: 'ONLINE',
        passengerName: values.passengerName,
        passengerPhone: values.passengerPhone,
        promoCode: values.promoCode || undefined,
      });
      const result = await confirmBooking(token, held.id, {
        passengerName: values.passengerName,
        passengerPhone: values.passengerPhone,
        paymentMethod: values.paymentMethod,
      });
      router.push(`/${tenant}/booking/${result.booking.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed. Please try again.');
      setStep('checkout');
    }
  }

  if (!trip) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground">
        {!error && <Loader2 className="h-5 w-5 animate-spin" />}
        {error ?? 'Loading trip...'}
      </div>
    );
  }

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground">Departs {trip.departureAtEthiopian}</h1>
      </div>

      {/* Stepper */}
      <ol className="mb-8 flex items-center gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                i < stepIndex ? 'bg-primary text-primary-foreground' : i === stepIndex ? 'bg-primary text-primary-foreground ring-4 ring-primary/20' : 'bg-muted text-muted-foreground',
              )}
            >
              {i + 1}
            </span>
            <span className={cn('hidden font-medium sm:inline', i <= stepIndex ? 'text-foreground' : 'text-muted-foreground')}>{s.label}</span>
            {i < STEPS.length - 1 && <span className={cn('h-px flex-1', i < stepIndex ? 'bg-primary' : 'bg-border')} />}
          </li>
        ))}
      </ol>

      {error && <p className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

      {step === 'seats' && (
        <Card className="p-5">
          <p className="mb-5 text-sm text-muted-foreground">Select your seat(s)</p>

          <div className="mx-auto max-w-xs rounded-2xl border border-border bg-muted/40 p-4">
            <div className="mb-4 rounded-full bg-muted py-1 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">Front</div>
            <div className="space-y-2">
              {chunkIntoRows(seats).map((row, i) => (
                <div key={i} className="grid grid-cols-4 gap-2">
                  {row.map((s) => {
                    const isSelected = selected.includes(s.seatId);
                    return (
                      <button
                        key={s.seatId}
                        disabled={!s.available}
                        onClick={() => toggleSeat(s.seatId)}
                        className={cn(
                          'rounded-t-lg rounded-b-sm border px-1 py-2.5 text-xs font-semibold transition-all',
                          !s.available && 'cursor-not-allowed border-border bg-muted text-muted-foreground/50',
                          s.available && isSelected && 'border-primary bg-primary text-primary-foreground shadow-sm',
                          s.available && !isSelected && s.type === 'VIP' && 'border-amber-300 bg-amber-50 text-amber-800 hover:border-amber-400 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300',
                          s.available && !isSelected && s.type === 'STANDARD' && 'border-border bg-card text-foreground hover:border-primary/50',
                        )}
                      >
                        {s.seatNumber}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-border bg-card" /> Standard
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950" /> VIP
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-primary bg-primary" /> Selected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-border bg-muted" /> Booked
            </span>
          </div>
        </Card>
      )}

      {(step === 'checkout' || step === 'paying') && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_260px]">
          <form id="checkout-form" onSubmit={handleSubmit(onBookNow)} className="space-y-4">
            <Card className="space-y-4 p-5">
              <div>
                <Label htmlFor="passengerName" className="mb-1.5">
                  Passenger name
                </Label>
                <Input id="passengerName" {...register('passengerName')} />
                {errors.passengerName && <p className="mt-1 text-sm text-destructive">{errors.passengerName.message}</p>}
              </div>
              <div>
                <Label htmlFor="passengerPhone" className="mb-1.5">
                  Phone number
                </Label>
                <Input id="passengerPhone" {...register('passengerPhone')} />
                {errors.passengerPhone && <p className="mt-1 text-sm text-destructive">{errors.passengerPhone.message}</p>}
              </div>
              <div>
                <Label htmlFor="promoCode" className="mb-1.5">
                  Promo code (optional)
                </Label>
                <Input id="promoCode" className="font-mono uppercase" {...register('promoCode')} />
              </div>
              <div>
                <Label className="mb-2">Payment method</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(['TELEBIRR', 'CARD', 'CASH'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setValue('paymentMethod', m)}
                      className={cn(
                        'rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors',
                        paymentMethod === m ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-foreground/30',
                      )}
                    >
                      {m === 'CASH' ? 'Cash' : m === 'TELEBIRR' ? 'Telebirr' : 'Card'}
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          </form>

          {/* Order summary */}
          <Card className="h-fit space-y-3 p-5">
            <h2 className="font-semibold text-foreground">Summary</h2>
            <div className="flex flex-wrap gap-1.5">
              {selectedSeatNumbers().map((n) => (
                <Badge key={n} variant="secondary">
                  Seat {n}
                </Badge>
              ))}
            </div>
            <div className="space-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
              <div className="flex justify-between">
                <span>Seats x {selected.length}</span>
              </div>
              {quote?.breakdown?.discountCents != null && Number(quote.breakdown.discountCents) > 0 && (
                <div className="flex justify-between text-primary">
                  <span>Promo discount</span>
                  <span>-{(Number(quote.breakdown.discountCents) / 100).toFixed(2)}</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="font-medium text-foreground">Total</span>
              <span className="text-xl font-bold text-primary">
                {quote ? `${(quote.amountCents / 100).toFixed(2)} ${quote.currency}` : <Loader2 className="h-4 w-4 animate-spin" />}
              </span>
            </div>
          </Card>
        </div>
      )}

      {/* Sticky bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{selected.length} seat(s) selected</p>
            {quote && step !== 'seats' && (
              <p className="text-lg font-bold text-primary">
                {(quote.amountCents / 100).toFixed(2)} {quote.currency}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {step === 'checkout' && (
              <Button type="button" variant="outline" onClick={() => setStep('seats')}>
                Back
              </Button>
            )}
            {step === 'seats' && (
              <Button disabled={selected.length === 0} onClick={() => setStep('checkout')} className="px-6">
                Continue <ChevronRight className="h-4 w-4" />
              </Button>
            )}
            {(step === 'checkout' || step === 'paying') && (
              <Button type="submit" form="checkout-form" disabled={step === 'paying'} className="px-6">
                {step === 'paying' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Processing...
                  </>
                ) : (
                  'Pay and book'
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
