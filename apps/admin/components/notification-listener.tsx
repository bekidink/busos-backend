'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/lib/auth';
import { getApiOrigin, getAuthToken, type NotificationSocketPayload } from '@/lib/api';

/** Human-friendly label for each event type shown in the toast title. */
const EVENT_LABELS: Record<string, string> = {
  TRIP_DEPARTURE_REMINDER: 'Trip departure reminder',
  TRIP_DELAYED: 'Trip delayed',
  TRIP_CANCELLED: 'Trip cancelled',
  BOOKING_CONFIRMED: 'Booking confirmed',
  REFUND_ISSUED: 'Refund issued',
  SUPPORT_TICKET_UPDATED: 'Support ticket updated',
  EMERGENCY_ALERT: 'Emergency alert',
};

function describePayload(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const obj = payload as Record<string, unknown>;
  // Best-effort human summary - fall back to a compact JSON dump for anything unrecognized.
  const parts = Object.entries(obj)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join(' · ') : JSON.stringify(obj).slice(0, 160);
}

/**
 * Mounted once in the dashboard layout. Opens a websocket to the notification service as soon
 * as a user is authenticated, and surfaces every pushed `notification` event as a toast -
 * see services/notification/src/notifications.gateway.ts / notification.service.ts for the
 * server side of this contract.
 */
export function NotificationListener() {
  const { user, ready } = useAuth();
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!ready || !user) return;
    const token = getAuthToken();
    if (!token) return;

    const socket = io(getApiOrigin(), {
      auth: { token },
      path: '/api/v1/notifications/socket.io/',
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('notification', (event: NotificationSocketPayload) => {
      const title = EVENT_LABELS[event.eventType] ?? event.eventType;
      const description = describePayload(event.payload);
      if (event.eventType === 'EMERGENCY_ALERT') {
        toast.error(title, { description });
      } else {
        toast.info(title, { description });
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
    // Re-connect if the signed-in user changes (e.g. sign-out then a different sign-in).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id]);

  return null;
}
