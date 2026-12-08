import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { bookingService } from '../services/booking.service';
import { BookingFilters, CreateBookingPayload, CancelBookingPayload } from '../types/booking.types';
import { useToast } from '@/components/ui/toast';

export const bookingKeys = {
  all: ['bookings'] as const,
  list: (filters: BookingFilters) => ['bookings', 'list', filters] as const,
  detail: (id: string) => ['bookings', 'detail', id] as const,
  deletionRequests: (propertyId?: string) => ['bookings', 'deletion-requests', propertyId] as const,
  occupancy: (propertyId: string, from: string, to: string) => ['bookings', 'occupancy', propertyId, from, to] as const,
};

function invalidateBookingRelatedQueries(queryClient: any) {
  queryClient.invalidateQueries({ queryKey: bookingKeys.all });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['guests'] });
  queryClient.invalidateQueries({ queryKey: ['analytics'] });
}

export function useBookingsQuery(filters: BookingFilters, refetchInterval?: number | false) {
  return useQuery({
    queryKey: bookingKeys.list(filters),
    queryFn: () => bookingService.getBookings(filters),
    staleTime: 10000,
    // Keep the current rows on screen while a new filter/tab loads, but never show another property's rows.
    placeholderData: (prev, prevQuery) =>
      (prevQuery?.queryKey[2] as BookingFilters | undefined)?.propertyId === filters.propertyId ? prev : undefined,
    refetchInterval,
  });
}

export function useBookingDetailQuery(id: string) {
  return useQuery({
    queryKey: bookingKeys.detail(id),
    queryFn: () => bookingService.getBookingById(id),
    enabled: !!id,
    staleTime: 10000,
  });
}

export function useCreateBookingMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => {
      const idempotencyKey = crypto.randomUUID();
      return bookingService.createBooking(payload, idempotencyKey);
    },
    onSuccess: () => {
      toast.success('Booking created successfully', 'Booking Created');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to create booking', 'Booking Error');
    },
  });
}

export function useUpdateBookingMutation(bookingId: string) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (payload: Partial<CreateBookingPayload>) =>
      bookingService.updateBooking(bookingId, payload),
    onSuccess: () => {
      toast.success('Booking updated successfully', 'Booking Updated');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to update booking', 'Update Error');
    },
  });
}

export function useCancelBookingMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CancelBookingPayload }) =>
      bookingService.cancelBooking(id, payload),
    onSuccess: () => {
      toast.success('Booking cancelled', 'Cancelled');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to cancel booking', 'Cancel Error');
    },
  });
}

export function useCheckInMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (id: string) => bookingService.checkIn(id),
    onSuccess: () => {
      toast.success('Guest checked in', 'Check-In');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Check-in failed', 'Error');
    },
  });
}

export function useCheckOutMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (id: string) => bookingService.checkOut(id),
    onSuccess: () => {
      toast.success('Guest checked out', 'Check-Out');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Check-out failed', 'Error');
    },
  });
}

export function useRevertStatusMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'CONFIRMED' | 'CHECKED_IN' }) =>
      bookingService.updateStatus(id, status),
    onSuccess: (_, variables) => {
      toast.success(`Booking status reverted to ${variables.status.replace('_', ' ')}`, 'Status Reverted');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to revert status', 'Error');
    },
  });
}

export function useDeleteBookingMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (id: string) => bookingService.softDeleteBooking(id),
    onSuccess: () => {
      toast.success('Booking deleted', 'Deleted');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to delete', 'Error');
    },
  });
}

export function useRequestDeletionMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      bookingService.requestDeletion(id, reason),
    onSuccess: () => {
      toast.success('Deletion request submitted', 'Request Sent');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to request deletion', 'Error');
    },
  });
}

export function useDeletionRequestsQuery(propertyId?: string) {
  return useQuery({
    queryKey: bookingKeys.deletionRequests(propertyId),
    queryFn: () => bookingService.getDeletionRequests(propertyId),
    staleTime: 10000,
  });
}

export function useApproveDeletionMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (requestId: string) => bookingService.approveDeletion(requestId),
    onSuccess: () => {
      toast.success('Deletion approved', 'Approved');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to approve', 'Error');
    },
  });
}

export function useRejectDeletionMutation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: (requestId: string) => bookingService.rejectDeletion(requestId),
    onSuccess: () => {
      toast.success('Deletion rejected', 'Rejected');
      invalidateBookingRelatedQueries(queryClient);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to reject', 'Error');
    },
  });
}

export function useOccupancyQuery(propertyId: string, from: string, to: string) {
  return useQuery({
    queryKey: bookingKeys.occupancy(propertyId, from, to),
    queryFn: () => bookingService.getOccupancy(propertyId, from, to),
    enabled: !!propertyId && !!from && !!to,
    staleTime: 5000,
    // Moving to the next month keeps the grid visible until the new range arrives.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === propertyId ? prev : undefined),
  });
}
