import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { usePropertyStore } from '@/features/properties';
import { useToast } from '@/components/ui/toast';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000/realtime';

export function usePropertyRealtimeSync(): { socket: Socket | null; isConnected: boolean } {
  const activeProperty = usePropertyStore((s) => s.activeProperty);
  const queryClient = useQueryClient();
  const toast = useToast();
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!activeProperty?.id) return;

    // Connect to NestJS Socket.IO gateway namespace /realtime
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      // Sends the httpOnly access_token cookie; the gateway rejects unauthenticated sockets.
      withCredentials: true,
    });

    socketRef.current = socket;

    // Several events often arrive together (booking + room + invoice). Collect the keys and
    // refresh each one once, 300ms later, instead of refetching every list per event.
    const pending = new Set<string>();
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const refresh = (...keys: string[]) => {
      keys.forEach((k) => pending.add(k));
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        const batch = [...pending];
        pending.clear();
        batch.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      }, 300);
    };

    socket.on('connect', () => {
      setIsConnected(true);
      socket.emit('join_property', { propertyId: activeProperty.id });
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    // Handle real-time booking updates from other connected devices
    socket.on('booking_created', (data: any) => {
      toast.info(
        `New booking received for ${data?.guestName || 'a guest'}!`,
        '⚡ Live Multi-Device Update'
      );
      refresh('bookings', 'dashboard', 'occupancy', 'guests');
    });

    socket.on('booking_updated', (data: any) => {
      toast.info(
        `Booking status updated for ${data?.guestName || 'a guest'}`,
        '⚡ Live Multi-Device Update'
      );
      refresh('bookings', 'dashboard', 'occupancy');
    });

    socket.on('room_status_changed', () => {
      toast.info('Room cleanliness status updated', '⚡ Live Housekeeping Update');
      refresh('housekeeping', 'rooms');
    });

    // Invoice PDF finished in the background worker: refresh bookings (they carry their invoices).
    socket.on('invoice_ready', (data: any) => {
      toast.success(`Invoice ${data?.invoiceNumber ?? ''} is ready to download and share.`, 'PDF ready');
      refresh('bookings', 'invoices');
    });

    socket.on('invoice_failed', () => {
      toast.error('The invoice PDF could not be made. Download still works: it builds the PDF on request.', 'PDF failed');
      refresh('bookings');
    });

    // Handle WebSocket live system notifications broadcasted from backend
    socket.on('notification_created', (data: any) => {
      toast.info(data?.message || 'New in-app notification', data?.title || '🔔 System Announcement');
      refresh('notifications');
    });

    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      if (activeProperty?.id) {
        socket.emit('leave_property', { propertyId: activeProperty.id });
      }
      socket.disconnect();
      setIsConnected(false);
    };
  }, [activeProperty?.id, queryClient, toast]);

  return { socket: socketRef.current, isConnected };
}
