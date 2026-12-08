import { useQuery } from '@tanstack/react-query';
import { httpClient } from '@/lib/api/http-client';
import type { CrudAction, ModulePermissions } from '@/features/access/access.api';

interface MyAccess {
  permissions: ModulePermissions;
  roleName: string | null;
}

/** What the signed-in user may do. The server enforces it; this only shapes the screen. */
export function usePermissions() {
  const query = useQuery({
    queryKey: ['access', 'me'],
    queryFn: async () => {
      const raw: any = await httpClient.get('/access/me');
      return (raw?.data ?? raw) as MyAccess;
    },
    staleTime: 60000,
    retry: 1,
  });

  const permissions = query.data?.permissions;
  // If permissions cannot be loaded, show the screens and let the server decide.
  const can = (module: string, action: CrudAction = 'read') =>
    permissions ? Boolean(permissions[module]?.[action]) : query.isError;

  return { can, roleName: query.data?.roleName ?? null, isLoading: query.isLoading };
}
