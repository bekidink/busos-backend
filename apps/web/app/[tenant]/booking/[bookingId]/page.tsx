'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, Loader2, Ticket } from 'lucide-react';
import { useGuestSession } from '../../session';
import { getBooking, type Booking } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const STATUS_VARIANT: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  CAPTURED: 'default',
  PENDING: 'secondary',
  FAILED: 'destructive',
  REFUNDED: 'outline',
};

export default function BookingConfirmationPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = use(params);
  const { tenant } = useParams<{ tenant: string }>();
  const { token } = useGuestSession();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBooking(token, bookingId)
      .then(setBooking)
      .catch(() => setError('Could not load this booking.'));
  }, [token, bookingId]);

  if (error) {
    return <div className="flex min-h-screen items-center justify-center px-4 text-center text-destructive">{error}</div>;
  }
  if (!booking) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading...
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <h1 className="mt-4 text-2xl font-bold text-foreground">Booking confirmed</h1>
        <p className="mt-1 text-muted-foreground">Your tickets are ready - keep your PNR for the counter.</p>
      </div>

      {/* Ticket stub */}
      <div className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10">
        <div className="bg-gradient-to-br from-primary to-neutral-950 px-6 py-5 text-center text-primary-foreground">
          <p className="text-xs font-medium uppercase tracking-widest opacity-70">Booking reference</p>
          <p className="mt-1 text-4xl font-bold tracking-[0.25em]">{booking.pnr}</p>
          <span className={cn('mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold')}>{booking.status}</span>
        </div>

        <div className="relative px-6 py-5">
          <div className="absolute -left-3 top-0 h-6 w-6 -translate-y-1/2 rounded-full bg-background" />
          <div className="absolute -right-3 top-0 h-6 w-6 -translate-y-1/2 rounded-full bg-background" />
          <div className="border-b border-dashed border-border" />

          <h2 className="mb-3 mt-5 flex items-center gap-2 font-semibold text-foreground">
            <Ticket className="h-4 w-4 text-primary" /> Tickets
          </h2>
          <ul className="divide-y divide-border">
            {booking.tickets.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium text-foreground">{t.passengerName}</p>
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    Seat {t.seatNumber} <Badge variant="secondary">{t.status}</Badge>
                  </p>
                </div>
                <span className="font-medium text-foreground">{(t.fareAmountCents / 100).toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative px-6 pb-6">
          <div className="absolute -left-3 top-0 h-6 w-6 -translate-y-1/2 rounded-full bg-background" />
          <div className="absolute -right-3 top-0 h-6 w-6 -translate-y-1/2 rounded-full bg-background" />
          <div className="border-b border-dashed border-border" />

          <h2 className="mb-3 mt-5 font-semibold text-foreground">Payment</h2>
          {booking.payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between py-1 text-sm">
              <span className="text-muted-foreground">{p.method}</span>
              <Badge variant={STATUS_VARIANT[p.status] ?? 'outline'}>{p.status}</Badge>
              <span className="font-semibold text-foreground">
                {(p.amountCents / 100).toFixed(2)} {booking.currency}
              </span>
            </div>
          ))}
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
            <span className="font-medium text-foreground">Total paid</span>
            <span className="text-lg font-bold text-primary">
              {(booking.totalAmountCents / 100).toFixed(2)} {booking.currency}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-8 flex justify-center">
        <Button variant="outline" render={<Link href={`/${tenant}`}>Book another trip</Link>} />
      </div>
    </main>
  );
}
