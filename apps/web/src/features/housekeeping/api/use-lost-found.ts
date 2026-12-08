import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '@/lib/api/http-client';

export type LostFoundStatus = 'STORED' | 'RETURNED' | 'DISPOSED';

export interface LostFoundItem {
  id: string;
  propertyId: string;
  roomUnitId: string | null;
  bookingId: string | null;
  description: string;
  category: string | null;
  foundAt: string;
  foundByName: string | null;
  storageLocation: string | null;
  status: LostFoundStatus;
  guestName: string | null;
  guestPhone: string | null;
  returnedTo: string | null;
  closedAt: string | null;
  notes: string | null;
  createdAt: string;
  roomUnit: { id: string; unitNumber: string; roomType?: { name: string } } | null;
  loggedByUser: { id: string; email: string; fullName: string | null } | null;
  _count?: { photos: number };
}

export interface LostFoundList {
  items: LostFoundItem[];
  summary: { stored: number; returned: number; disposed: number };
}

export interface NewLostFoundItem {
  propertyId?: string;
  roomUnitId?: string;
  description: string;
  category?: string;
  foundAt?: string;
  foundByName?: string;
  storageLocation?: string;
  guestName?: string;
  guestPhone?: string;
  notes?: string;
}

export const LOST_FOUND_CATEGORIES = ['Phone or electronics', 'Charger or cable', 'Clothing', 'Jewellery or watch', 'Documents or ID', 'Wallet or cash', 'Bag', 'Toiletries', 'Other'];

const unwrap = <T,>(raw: any): T => (raw?.data && !Array.isArray(raw.data) && raw.items === undefined ? raw.data : raw);

export const lostFoundKeys = {
  all: ['lost-found'] as const,
  list: (propertyId?: string, status?: string, search?: string) => ['lost-found', propertyId, status ?? '', search ?? ''] as const,
};

export function useLostFoundQuery(propertyId?: string, status?: string, search?: string) {
  return useQuery({
    queryKey: lostFoundKeys.list(propertyId, status, search),
    queryFn: async () => {
      const q = new URLSearchParams();
      if (propertyId) q.set('propertyId', propertyId);
      if (status) q.set('status', status);
      if (search) q.set('search', search);
      return unwrap<LostFoundList>(await httpClient.get<any>(`/lost-found?${q}`));
    },
    enabled: !!propertyId,
    staleTime: 15000,
    placeholderData: (prev) => prev,
  });
}

export function useCreateLostFoundMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (data: NewLostFoundItem) => unwrap<LostFoundItem>(await httpClient.post<any>('/lost-found', data)),
    onSuccess: () => client.invalidateQueries({ queryKey: lostFoundKeys.all }),
  });
}

export function useUpdateLostFoundMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: string; status?: LostFoundStatus; returnedTo?: string; storageLocation?: string; notes?: string }) =>
      unwrap<LostFoundItem>(await httpClient.patch<any>(`/lost-found/${id}`, data)),
    onSuccess: () => client.invalidateQueries({ queryKey: lostFoundKeys.all }),
  });
}

export interface LostFoundPhoto {
  id: string;
  dataUrl: string;
  createdAt: string;
}

export const MAX_LOST_FOUND_PHOTOS = 4;

export function useLostFoundPhotosQuery(itemId: string | null | undefined) {
  return useQuery({
    queryKey: ['lost-found', 'photos', itemId ?? ''] as const,
    queryFn: async () => {
      const raw = await httpClient.get<any>(`/lost-found/${itemId}/photos`);
      return (Array.isArray(raw) ? raw : raw?.data ?? []) as LostFoundPhoto[];
    },
    enabled: !!itemId,
    staleTime: 60000,
  });
}

export function useAddLostFoundPhotoMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, dataUrl }: { itemId: string; dataUrl: string }) => httpClient.post<any>(`/lost-found/${itemId}/photos`, { dataUrl }),
    onSuccess: () => client.invalidateQueries({ queryKey: lostFoundKeys.all }),
  });
}

export function useRemoveLostFoundPhotoMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, photoId }: { itemId: string; photoId: string }) => httpClient.delete<any>(`/lost-found/${itemId}/photos/${photoId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: lostFoundKeys.all }),
  });
}
