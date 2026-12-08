'use client';

import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { housekeepingService, RoomUnit } from '../services/housekeeping.service';
import { housekeepingKeys } from '../api/use-housekeeping';

export interface AssigneeOption {
  userId: string;
  name: string;
}

/**
 * Who cleans this room. Assigning creates (or re-assigns) the room's open cleaning task, so the
 * choice is saved for everyone. Marking the room clean closes the task.
 */
export function RoomAssigneeSelect({
  unit,
  options,
  canAssign,
}: {
  unit: RoomUnit;
  options: AssigneeOption[];
  canAssign: boolean;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const openTask = unit.tasks?.find((t) => t.status !== 'COMPLETED' && !t.reportedIssue);
  const current = openTask?.assignedToUserId ?? '';
  const currentName = openTask?.assignedToUser?.fullName || openTask?.assignedToUser?.email;

  const assign = useMutation({
    mutationFn: (userId: string) =>
      openTask ? housekeepingService.updateTask(openTask.id, undefined, undefined, userId) : housekeepingService.createTask(unit.id, undefined, userId),
    onSuccess: (_d, userId) => {
      toast.success(`Room ${unit.unitNumber} assigned to ${options.find((o) => o.userId === userId)?.name ?? 'staff'}.`);
      client.invalidateQueries({ queryKey: housekeepingKeys.all });
    },
    onError: (err: any) => toast.error(err?.message || 'Not assigned.'),
  });

  if (!canAssign) {
    return <span className="text-xs text-slate-600 dark:text-slate-300">{currentName ?? 'Not assigned'}</span>;
  }

  // Keep the current assignee visible even if they are not in the list (e.g. since removed).
  const list = current && !options.some((o) => o.userId === current) ? [{ userId: current, name: currentName ?? 'Assigned' }, ...options] : options;

  return (
    <select
      aria-label={`Who cleans room ${unit.unitNumber}`}
      value={current}
      disabled={assign.isPending}
      onChange={(e) => e.target.value && assign.mutate(e.target.value)}
      className="w-full max-w-[150px] cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
    >
      {!current && <option value="">Not assigned</option>}
      {list.map((o) => (
        <option key={o.userId} value={o.userId}>
          {o.name}
        </option>
      ))}
    </select>
  );
}
