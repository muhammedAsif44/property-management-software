import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '@/lib/api/http-client';

export type ChargeCategory = 'MINIBAR' | 'FOOD' | 'LAUNDRY' | 'TRANSPORT' | 'OTHER';

export const CHARGE_CATEGORY_LABEL: Record<ChargeCategory, string> = {
  MINIBAR: 'Minibar',
  FOOD: 'Food and drinks',
  LAUNDRY: 'Laundry',
  TRANSPORT: 'Transport',
  OTHER: 'Other',
};

export interface BookingCharge {
  id: string;
  category: ChargeCategory;
  description: string;
  quantity: number;
  unitPrice: string | number;
  amount: string | number;
  chargedOn: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  createdByUser: { email: string; fullName: string | null } | null;
}

const unwrap = <T,>(raw: any): T => (raw?.data ?? raw) as T;

const chargesKey = (bookingId: string) => ['bookings', 'charges', bookingId] as const;

export function useBookingChargesQuery(bookingId: string | null | undefined) {
  return useQuery({
    queryKey: chargesKey(bookingId ?? ''),
    queryFn: async () => unwrap<{ charges: BookingCharge[]; total: number }>(await httpClient.get<any>(`/bookings/${bookingId}/charges`)),
    enabled: !!bookingId,
    staleTime: 15000,
  });
}

/** Adding or voiding a charge moves the booking total and balance: refresh bookings and the cash book. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ['bookings'] });
    client.invalidateQueries({ queryKey: ['finance'] });
    client.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function useAddChargeMutation(bookingId: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (data: { category: ChargeCategory; description: string; quantity: number; unitPrice: number }) =>
      httpClient.post<any>(`/bookings/${bookingId}/charges`, data),
    onSuccess: refresh,
  });
}

export function useVoidChargeMutation(bookingId: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ chargeId, reason }: { chargeId: string; reason: string }) =>
      httpClient.post<any>(`/bookings/${bookingId}/charges/${chargeId}/void`, { reason }),
    onSuccess: refresh,
  });
}
