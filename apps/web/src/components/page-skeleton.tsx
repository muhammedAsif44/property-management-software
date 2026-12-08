import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';

/** Shown instantly while the next page's code loads, so a click never looks frozen. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex-1 w-full px-4 lg:px-6 py-5 lg:py-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56 dark:bg-slate-800" />
          <Skeleton className="h-4 w-80 max-w-full dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 dark:bg-slate-800" />
          ))}
        </div>
        <Skeleton className="h-[420px] dark:bg-slate-800" />
      </div>
    </div>
  );
}
