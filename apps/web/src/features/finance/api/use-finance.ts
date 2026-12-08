import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '@/lib/api/http-client';

export type ExpenseCategory =
  | 'SALARIES'
  | 'UTILITIES'
  | 'SUPPLIES'
  | 'MAINTENANCE'
  | 'FOOD_AND_BEVERAGE'
  | 'COMMISSION'
  | 'MARKETING'
  | 'TAXES'
  | 'RENT'
  | 'OTHER';

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'ONLINE';

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  SALARIES: 'Salaries and wages',
  UTILITIES: 'Electricity, water, gas',
  SUPPLIES: 'Room and cleaning supplies',
  MAINTENANCE: 'Repairs and maintenance',
  FOOD_AND_BEVERAGE: 'Food and drinks',
  COMMISSION: 'Agent commission',
  MARKETING: 'Marketing and listings',
  TAXES: 'Taxes and fees',
  RENT: 'Rent and lease',
  OTHER: 'Other',
};

export const PAYMENT_MODE_LABEL: Record<PaymentMode, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CREDIT_CARD: 'Credit card',
  DEBIT_CARD: 'Debit card',
  ONLINE: 'Online',
};

export interface CashbookEntry {
  id: string;
  kind: 'IN' | 'REFUND' | 'OUT';
  date: string;
  at: string;
  amount: number;
  mode: PaymentMode;
  label: string;
  detail: string | null;
  bookingId: string | null;
  category: ExpenseCategory | null;
  by: string | null;
}

export interface Cashbook {
  range: { from: string; to: string };
  totals: { received: number; refunded: number; moneyIn: number; moneyOut: number; net: number };
  /** Extra charges billed to guests in the period (they become money in when paid). */
  charges: { total: number; byCategory: Partial<Record<string, number>> };
  /** Business dates in the period whose cash has been counted and locked. */
  closedDays: string[];
  inByMode: Partial<Record<PaymentMode, number>>;
  outByMode: Partial<Record<PaymentMode, number>>;
  outByCategory: Partial<Record<ExpenseCategory, number>>;
  daily: { date: string; in: number; out: number }[];
  entries: CashbookEntry[];
}

const unwrap = <T,>(raw: any): T => (raw?.data && raw.totals === undefined && raw.id === undefined ? raw.data : raw);

export const financeKeys = {
  all: ['finance'] as const,
  cashbook: (propertyId?: string, from?: string, to?: string) => ['finance', 'cashbook', propertyId, from, to] as const,
};

export function useCashbookQuery(propertyId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: financeKeys.cashbook(propertyId, from, to),
    queryFn: async () => unwrap<Cashbook>(await httpClient.get<any>(`/finance/cashbook?propertyId=${propertyId}&from=${from}&to=${to}`)),
    enabled: !!propertyId && !!from && !!to,
    staleTime: 15000,
    placeholderData: (prev) => prev,
  });
}

export function useCreateExpenseMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      propertyId?: string;
      category: ExpenseCategory;
      amount: number;
      paidOn: string;
      mode: PaymentMode;
      payee?: string;
      note?: string;
    }) => unwrap<{ id: string }>(await httpClient.post<any>('/finance/expenses', data)),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKeys.all }),
  });
}

export function useDeleteExpenseMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => httpClient.delete<{ message: string }>(`/finance/expenses/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKeys.all }),
  });
}

export interface DayCloseLive {
  date: string;
  openingCash: number;
  openingFrom: string | null;
  cashIn: number;
  cashRefunds: number;
  cashOut: number;
  cashExpected: number;
  totals: Cashbook['totals'];
  inByMode: Cashbook['inByMode'];
  charges: Cashbook['charges'];
  arrivals: number;
  departures: number;
  entries: number;
}

export interface DayCloseRecord {
  id: string;
  date: string;
  openingCash: number;
  cashExpected: number;
  cashCounted: number;
  difference: number;
  summary: DayCloseLive;
  note: string | null;
  closedAt: string;
  closedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
}

export interface DayCloseView {
  date: string;
  isToday: boolean;
  close: DayCloseRecord | null;
  live: DayCloseLive;
  history: DayCloseRecord[];
}

export function useDayCloseQuery(propertyId: string | undefined, date: string, enabled = true) {
  return useQuery({
    queryKey: ['finance', 'day-close', propertyId, date] as const,
    queryFn: async () => unwrap<DayCloseView>(await httpClient.get<any>(`/finance/day-close?propertyId=${propertyId}&date=${date}`)),
    enabled: enabled && !!propertyId && !!date,
    staleTime: 5000,
  });
}

export function useCloseDayMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: { propertyId?: string; date: string; countedCash: number; note?: string }) =>
      httpClient.post<any>('/finance/day-close', data),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKeys.all }),
  });
}

export function useReopenDayMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => httpClient.post<any>(`/finance/day-close/${id}/reopen`, { reason }),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKeys.all }),
  });
}
