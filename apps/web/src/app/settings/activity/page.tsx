'use client';

import React from 'react';
import { History } from 'lucide-react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { buttonStyles, panelStyles } from '@/components/ui/panel';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useActivityQuery } from '@/features/access/access.api';

const sentence = (value: string) => {
  const text = value.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export default function ActivityPage() {
  const { data, isLoading, isError, refetch } = useActivityQuery();

  return (
    <SettingsShell title="Activity log" description="The latest 100 recorded changes." module="activity">
      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : isError ? (
        <div role="alert" className={`p-8 text-center ${panelStyles}`}>
          <p className="mb-3 text-sm">Could not load the activity log.</p>
          <button type="button" className={buttonStyles.outline} onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : !data?.entries.length ? (
        <EmptyState icon={History} title="Nothing yet" description="Recorded changes will appear here." />
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">What happened</th>
                <th className="px-5 py-3 font-semibold">Area</th>
                <th className="px-5 py-3 font-semibold">Who</th>
                <th className="px-5 py-3 font-semibold">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{sentence(entry.action)}</td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{sentence(entry.entityType)}</td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{entry.actor}</td>
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-500">
                    {new Date(entry.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsShell>
  );
}
