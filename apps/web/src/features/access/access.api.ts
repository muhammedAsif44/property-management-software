import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '@/lib/api/http-client';
import { useToast } from '@/components/ui/toast';

export const CRUD_ACTIONS = ['read', 'create', 'update', 'delete'] as const;
export type CrudAction = (typeof CRUD_ACTIONS)[number];
export type ActionFlags = Record<CrudAction, boolean>;
export type ModulePermissions = Record<string, ActionFlags>;
export type BuiltInRole = 'OWNER' | 'MANAGER' | 'RECEPTION_STAFF' | 'HOUSEKEEPING' | 'VIEWER';

export interface PermissionModule {
  key: string;
  area: string;
  label: string;
  description: string;
}

export interface RolesResponse {
  modules: PermissionModule[];
  builtIn: {
    role: BuiltInRole;
    locked: boolean;
    customised: boolean;
    userCount: number;
    permissions: ModulePermissions;
  }[];
  custom: {
    id: string;
    name: string;
    description: string | null;
    baseRole: BuiltInRole;
    userCount: number;
    permissions: ModulePermissions;
  }[];
}

export interface ActivityEntry {
  id: string;
  action: string;
  entityType: string;
  actor: string;
  createdAt: string;
}

export const ROLE_LABEL: Record<BuiltInRole, string> = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  RECEPTION_STAFF: 'Reception',
  HOUSEKEEPING: 'Housekeeping',
  VIEWER: 'Viewer',
};

const unwrap = <T,>(raw: any): T => (raw?.data ?? raw) as T;

export const noAccess = (): ActionFlags => ({ read: false, create: false, update: false, delete: false });
export const readOnly = (): ActionFlags => ({ ...noAccess(), read: true });
export const fullAccess = (): ActionFlags => ({ read: true, create: true, update: true, delete: true });

export function summarizeAccess(flags: ActionFlags): string {
  const granted = CRUD_ACTIONS.filter((a) => flags[a]);
  if (granted.length === 0) return 'No access';
  if (granted.length === CRUD_ACTIONS.length) return 'Full access';
  if (granted.length === 1 && flags.read) return 'View only';
  return granted.map((a) => a.charAt(0).toUpperCase() + a.slice(1)).join(', ');
}

export function useRolesQuery(enabled = true) {
  return useQuery({
    queryKey: ['access', 'roles'],
    queryFn: async () => unwrap<RolesResponse>(await httpClient.get('/access/roles')),
    enabled,
  });
}

export function useActivityQuery() {
  return useQuery({
    queryKey: ['access', 'activity'],
    queryFn: async () => unwrap<{ entries: ActivityEntry[] }>(await httpClient.get('/access/activity')),
  });
}

export function useRoleMutations() {
  const client = useQueryClient();
  const toast = useToast();
  const options = {
    onSuccess: (raw: any) => {
      toast.success(unwrap<{ message: string }>(raw).message || 'Saved');
      client.invalidateQueries({ queryKey: ['access'] });
      client.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (error: any) => toast.error(error?.message || 'Something went wrong. Try again.'),
  };

  return {
    saveBuiltIn: useMutation({
      mutationFn: ({ role, permissions }: { role: BuiltInRole; permissions: ModulePermissions }) =>
        httpClient.put(`/access/roles/built-in/${role}`, { permissions }),
      ...options,
    }),
    resetBuiltIn: useMutation({
      mutationFn: (role: BuiltInRole) => httpClient.delete(`/access/roles/built-in/${role}`),
      ...options,
    }),
    create: useMutation({
      mutationFn: (body: { name: string; description?: string; baseRole: BuiltInRole }) =>
        httpClient.post<any>('/access/roles/custom', body),
      ...options,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string; name?: string; description?: string; permissions?: ModulePermissions }) =>
        httpClient.patch(`/access/roles/custom/${id}`, body),
      ...options,
    }),
    remove: useMutation({
      mutationFn: (id: string) => httpClient.delete(`/access/roles/custom/${id}`),
      ...options,
    }),
  };
}
