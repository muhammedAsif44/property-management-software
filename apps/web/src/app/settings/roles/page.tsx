'use client';

import React from 'react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { RolePermissionsView } from '@/features/access/role-permissions-view';

export default function RolesPage() {
  return (
    <SettingsShell title="Roles and permissions" description="Pick a role, then choose what it can do in each area." module="roles">
      <RolePermissionsView />
    </SettingsShell>
  );
}
