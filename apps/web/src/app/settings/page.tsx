'use client';

import React from 'react';
import { Building2, Globe, History, Hotel, Palette, ShieldCheck, UserRound, Users } from 'lucide-react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { SettingRow, SettingsPanel } from '@/components/ui/panel';
import { useRolesQuery } from '@/features/access/access.api';
import { useStaffDirectoryQuery } from '@/features/staff';
import { usePropertyStore } from '@/features/properties';
import { usePermissions } from '@/lib/permissions/use-permissions';

export default function SettingsOverviewPage() {
  const { can } = usePermissions();
  const property = usePropertyStore((s) => s.activeProperty);
  const roles = useRolesQuery(can('roles'));
  const staff = useStaffDirectoryQuery(property?.id);

  const accountCount = staff.data ? `${staff.data.total} staff` : undefined;
  const roleCount = roles.data ? `${roles.data.builtIn.length + roles.data.custom.length} roles` : undefined;

  return (
    <SettingsShell title="Settings" description="Your property, your team and your own account.">
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {(can('accounts') || can('roles') || can('activity')) && (
          <SettingsPanel title="People and access">
            {can('accounts') && <SettingRow icon={Users} title="Accounts" description="Add staff and choose their role." value={accountCount} href="/settings/accounts" />}
            {can('roles') && <SettingRow icon={ShieldCheck} title="Roles and permissions" description="Decide who can do what." value={roleCount} href="/settings/roles" />}
            {can('activity') && <SettingRow icon={History} title="Activity log" description="See what changed and who changed it." href="/settings/activity" />}
          </SettingsPanel>
        )}

        {(can('properties') || can('channels')) && (
          <SettingsPanel title="Property">
            {can('properties') && <SettingRow icon={Building2} title="Property setup" description="Details, times, room types, amenities, invoice design and bank." value={property?.name} href="/settings/property" />}
            {can('properties') && <SettingRow icon={Hotel} title="All properties" description="Add or switch between hotels and resorts." href="/properties" />}
            {can('channels') && <SettingRow icon={Globe} title="Channels" description="Booking.com, Expedia and other booking sites." href="/settings/channels" />}
          </SettingsPanel>
        )}

        <SettingsPanel title="My account">
          <SettingRow icon={UserRound} title="My profile" description="Change your password or email." href="/settings/profile" />
          <SettingRow icon={Palette} title="Appearance and language" description="Light or dark, English or Malayalam." href="/settings/appearance" />
        </SettingsPanel>
      </div>
    </SettingsShell>
  );
}
