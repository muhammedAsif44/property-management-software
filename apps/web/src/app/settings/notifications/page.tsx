'use client';

import React from 'react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { AdminNotificationComposer } from '@/features/notifications/components/admin-notification-composer';

export default function NotificationSettingsPage() {
  return (
    <SettingsShell title="Notifications" description="Send a message to your team. It appears in their notification bell." module="accounts">
      <div className="max-w-4xl">
        <AdminNotificationComposer scope="organization" />
      </div>
    </SettingsShell>
  );
}
