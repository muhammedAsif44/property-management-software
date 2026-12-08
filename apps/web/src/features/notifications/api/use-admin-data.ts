import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { httpClient as api } from '@/lib/api';

// ─── Query Keys ───
export const ADMIN_DASHBOARD_KEY = 'admin-dashboard';
export const ADMIN_PENDING_OWNERS_KEY = 'admin-pending-owners';
export const ADMIN_TENANTS_KEY = 'admin-tenants';
export const ADMIN_BACKUPS_KEY = 'admin-backups';

// ─── Types ───
export interface PlatformStats {
  totalTenants: number;
  totalProperties: number;
  totalBookings: number;
  totalRevenue: number;
  pendingApplications: number;
  totalCustomerUsers: number;
  recentTenants: RecentTenant[];
}

export interface RecentTenant {
  id: string;
  name: string;
  slug: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  createdAt: string;
  _count: { properties: number; users: number };
  users: {
    id: string;
    email: string;
    approvalStatus: string;
    owner?: { fullName: string };
  }[];
}

export interface PendingOwner {
  id: string;
  email: string;
  phone?: string;
  role: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  organization?: {
    id: string;
    name: string;
    slug: string;
  };
  owner?: {
    id: string;
    fullName: string;
    whatsappNumber?: string;
    defaultProperty?: {
      id: string;
      name: string;
    };
  };
}

export interface TenantOrg {
  id: string;
  name: string;
  slug: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  billingEmail: string;
  createdAt: string;
  _count: { properties: number; users: number };
  users: {
    id: string;
    email: string;
    approvalStatus: string;
    owner?: { fullName: string };
  }[];
  properties: {
    id: string;
    name: string;
    city: string;
  }[];
}

export interface BackupLog {
  id: string;
  propertyId: string;
  syncType: string;
  status: string;
  recordCounts: any;
  errorMessage?: string;
  createdAt: string;
  property?: {
    name: string;
    organization?: { name: string };
  };
}

// ─── Queries ───

export function useAdminDashboard() {
  return useQuery<PlatformStats>({
    queryKey: [ADMIN_DASHBOARD_KEY],
    queryFn: async () => {
      const res = await api.get<any>('/admin/dashboard');
      return res?.data || res;
    },
    staleTime: 30000,
    retry: 1,
  });
}

export function usePendingOwners(status?: string) {
  return useQuery<{ count: number; pendingOwners: PendingOwner[] }>({
    queryKey: [ADMIN_PENDING_OWNERS_KEY, status],
    queryFn: async () => {
      const url = status && status !== 'ALL' ? `/admin/pending-owners?status=${status}` : '/admin/pending-owners';
      const res = await api.get<any>(url);
      return res?.data || res;
    },
    staleTime: 15000,
    retry: 1,
  });
}

export function useAdminTenants() {
  return useQuery<{ count: number; tenants: TenantOrg[] }>({
    queryKey: [ADMIN_TENANTS_KEY],
    queryFn: async () => {
      const res = await api.get<any>('/admin/tenants');
      return res?.data || res;
    },
    staleTime: 30000,
    retry: 1,
  });
}

export function useAdminBackupLogs() {
  return useQuery<{ count: number; logs: BackupLog[] }>({
    queryKey: [ADMIN_BACKUPS_KEY],
    queryFn: async () => {
      const res = await api.get<any>('/admin/backups');
      return res?.data || res;
    },
    staleTime: 60000,
    retry: 1,
  });
}

// ─── Mutations ───

export function useApproveOwner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (userId: string) => {
      const res = await api.patch<any>(`/admin/owners/${userId}/approve`);
      return res?.data || res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ADMIN_PENDING_OWNERS_KEY] });
      queryClient.invalidateQueries({ queryKey: [ADMIN_DASHBOARD_KEY] });
    },
  });
}

export function useRejectOwner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, rejectionReason }: { userId: string; rejectionReason?: string }) => {
      const res = await api.patch<any>(`/admin/owners/${userId}/reject`, { rejectionReason });
      return res?.data || res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ADMIN_PENDING_OWNERS_KEY] });
      queryClient.invalidateQueries({ queryKey: [ADMIN_DASHBOARD_KEY] });
    },
  });
}

export function useToggleOrgStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ orgId, status }: { orgId: string; status: string }) => {
      const res = await api.patch<any>(`/admin/tenants/${orgId}/status`, { status });
      return res?.data || res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ADMIN_TENANTS_KEY] });
      queryClient.invalidateQueries({ queryKey: [ADMIN_DASHBOARD_KEY] });
    },
  });
}

// ─── Directory, deep dive, backups, templates ───

export const ADMIN_USERS_KEY = 'admin-users';
export const ADMIN_TENANT_KEY = 'admin-tenant';
export const ADMIN_TEMPLATES_KEY = 'admin-invoice-templates';

export interface PlatformStatsExtra {
  approvedApplications?: number;
  rejectedApplications?: number;
  activeProperties?: number;
}

export interface AdminUser {
  id: string;
  email: string;
  phone?: string | null;
  role: string;
  isActive: boolean;
  approvalStatus: string;
  lastLoginAt?: string | null;
  createdAt: string;
  owner?: { fullName: string } | null;
  organization?: { id: string; name: string; subscriptionStatus: string } | null;
}

export interface TenantDeepDive {
  tenant: {
    id: string;
    name: string;
    slug: string;
    subscriptionStatus: string;
    createdAt: string;
    properties: { id: string; name: string; city?: string; status?: string; roomTypes: { id: string; name: string; totalUnits: number }[] }[];
    users: { id: string; email: string; role: string; approvalStatus: string; createdAt: string }[];
  };
  metrics: { totalProperties: number; totalUsers: number; totalBookings: number; totalAgencies: number };
  recentBookings: {
    id: string;
    status: string;
    checkInDate: string;
    checkOutDate: string;
    totalAmount: string | number;
    guest?: { fullName: string } | null;
    roomType?: { name: string } | null;
  }[];
  agencies: { id: string; name: string; pendingTac?: string | number; defaultTacRate?: string | number | null }[];
  backupLogs: BackupLog[];
}

export interface AdminTemplate {
  id: string;
  name: string;
  htmlContent: string;
  isDefault: boolean;
  status: string;
  createdAt: string;
  organization?: { id: string; name: string } | null;
}

const unwrap = (res: any) => res?.data ?? res;

export function useAdminTenantSearch(search: string) {
  return useQuery<{ count: number; tenants: TenantOrg[] }>({
    queryKey: [ADMIN_TENANTS_KEY, search],
    queryFn: async () => unwrap(await api.get<any>(`/admin/tenants${search ? `?search=${encodeURIComponent(search)}` : ''}`)),
    staleTime: 30000,
    retry: 1,
  });
}

export function useAdminUsers(params: { search: string; role: string; page: number }) {
  return useQuery<{ users: AdminUser[]; total: number; page: number; totalPages: number }>({
    queryKey: [ADMIN_USERS_KEY, params],
    queryFn: async () => {
      const q = new URLSearchParams({ page: String(params.page), limit: '25' });
      if (params.search) q.set('search', params.search);
      if (params.role) q.set('role', params.role);
      return unwrap(await api.get<any>(`/admin/users?${q.toString()}`));
    },
    placeholderData: (prev) => prev,
    retry: 1,
  });
}

export function useToggleUserBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      unwrap(await api.patch<any>(`/admin/users/${userId}/block`, { isActive })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [ADMIN_USERS_KEY] });
      queryClient.invalidateQueries({ queryKey: [ADMIN_TENANT_KEY] });
    },
  });
}

export function useTenantDeepDive(tenantId: string | null) {
  return useQuery<TenantDeepDive>({
    queryKey: [ADMIN_TENANT_KEY, tenantId],
    queryFn: async () => unwrap(await api.get<any>(`/admin/tenants/${tenantId}`)),
    enabled: !!tenantId,
    retry: 1,
  });
}

export function useAdminBackupLogsFiltered(status: string) {
  return useQuery<{ count: number; logs: BackupLog[] }>({
    queryKey: [ADMIN_BACKUPS_KEY, status],
    queryFn: async () => unwrap(await api.get<any>(`/admin/backups${status ? `?status=${status}` : ''}`)),
    staleTime: 30000,
    retry: 1,
  });
}

export function useRunBackupSnapshot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.post<any>('/admin/backups/run')) as { properties: number; succeeded: number; failed: number },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ADMIN_BACKUPS_KEY] }),
  });
}

export function useAdminTemplates() {
  return useQuery<AdminTemplate[]>({
    queryKey: [ADMIN_TEMPLATES_KEY],
    queryFn: async () => {
      const data = unwrap(await api.get<any>('/admin/invoice-templates'));
      return Array.isArray(data) ? data : data?.templates ?? [];
    },
    retry: 1,
  });
}

export function useSaveAdminTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (t: { id?: string; name: string; htmlContent: string; isDefault?: boolean }) =>
      t.id
        ? unwrap(await api.patch<any>(`/admin/invoice-templates/${t.id}`, { name: t.name, htmlContent: t.htmlContent, isDefault: t.isDefault }))
        : unwrap(await api.post<any>('/admin/invoice-templates', { name: t.name, htmlContent: t.htmlContent, isDefault: t.isDefault })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ADMIN_TEMPLATES_KEY] }),
  });
}
