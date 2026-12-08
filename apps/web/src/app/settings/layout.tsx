'use client';

import React from 'react';
import { SettingsWorkspace } from '@/components/settings/settings-shell';

/**
 * Shared Settings frame. Rendered once for every /settings/* route, so switching sections
 * swaps only the content pane: the sidebar, header and section rail do not remount.
 */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <SettingsWorkspace>{children}</SettingsWorkspace>;
}
