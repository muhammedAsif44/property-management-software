'use client';

import React from 'react';
import { Languages, Palette } from 'lucide-react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { SettingRow, SettingsPanel } from '@/components/ui/panel';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useTheme, Theme } from '@/lib/theme';
import { LanguageSwitcher } from '@/lib/i18n';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Device' },
];

export default function AppearancePage() {
  const { theme, setTheme } = useTheme();

  return (
    <SettingsShell title="Appearance" description="How the app looks on this device.">
      <div className="max-w-3xl">
        <SettingsPanel title="Display">
          <SettingRow
            icon={Palette}
            title="Theme"
            description="Light, dark, or follow your device."
            control={
              <SegmentedTabs variant="toggle" size="sm" label="Theme" options={THEMES} value={theme} onChange={setTheme} />
            }
          />
          <SettingRow icon={Languages} title="Language" description="English or Malayalam." control={<LanguageSwitcher />} />
        </SettingsPanel>
      </div>
    </SettingsShell>
  );
}
