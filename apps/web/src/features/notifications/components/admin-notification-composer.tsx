import React, { useState } from 'react';
import { useBroadcastAnnouncement, useCreateNotification } from '../api/use-notifications';
import { useToast } from '@/components/ui/toast';
import { buttonStyles, fieldStyles, panelStyles } from '@/components/ui/panel';
import { Send, Loader2, Bell, AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { usePropertyStore } from '@/features/properties';

interface AdminNotificationComposerProps {
  /**
   * organization: owner/manager messages their own team (POST /admin/notifications, org from token).
   * platform: Super Admin broadcast to every tenant (POST /admin/notifications/broadcast).
   */
  scope?: 'organization' | 'platform';
}

const labelClass = 'text-xs font-semibold text-slate-600 dark:text-slate-300';
const selectClass = `${fieldStyles} cursor-pointer appearance-none`;

export function AdminNotificationComposer({ scope = 'organization' }: AdminNotificationComposerProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const broadcast = useBroadcastAnnouncement();
  const createForTeam = useCreateNotification();
  const isPending = broadcast.isPending || createForTeam.isPending;
  const isPlatform = scope === 'platform';

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState(scope === 'platform' ? 'ANNOUNCEMENT' : 'SYSTEM');
  const [targetRole, setTargetRole] = useState('ALL');
  const [targetPropertyId, setTargetPropertyId] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const properties = usePropertyStore((s) => s.properties);
  // Earliest pickable expiry: tomorrow (the API rejects past dates).
  const minExpiry = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error(t('fillRequiredFields') || 'Add a title and a message.');
      return;
    }

    const payload = {
      title: title.trim(),
      message: message.trim(),
      type,
      targetRole: targetRole === 'ALL' ? undefined : targetRole,
      // End of the chosen day, local time.
      expiresAt: expiresOn ? new Date(`${expiresOn}T23:59:59`).toISOString() : undefined,
    };
    const callbacks = {
      onSuccess: () => {
        toast.success(isPlatform ? 'Sent to every organization.' : 'Sent to your team.', 'Notification sent');
        setTitle('');
        setMessage('');
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      },
      onError: (err: any) => {
        toast.error(err?.message || 'The notification was not sent. Try again.', 'Not sent');
      },
    };

    if (isPlatform) broadcast.mutate(payload, callbacks);
    else createForTeam.mutate({ ...payload, targetPropertyId: targetPropertyId || undefined }, callbacks);
  };

  const audienceLabel: Record<string, string> = {
    ALL: isPlatform ? 'Everyone, all organizations' : 'Everyone on your team',
    OWNER: 'Owners',
    MANAGER: 'Managers',
    RECEPTION_STAFF: 'Reception',
    HOUSEKEEPING: 'Housekeeping',
  };
  const isAlert = type === 'ALERT';

  return (
    <div className={`${panelStyles} grid gap-0 overflow-hidden lg:grid-cols-[minmax(0,1fr)_18rem]`}>
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className={labelClass}>{t('targetRole') || 'Send to'}</span>
            <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className={selectClass}>
              {Object.entries(audienceLabel).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={labelClass}>{t('type') || 'Type'}</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
              <option value={isPlatform ? 'ANNOUNCEMENT' : 'SYSTEM'}>Announcement</option>
              <option value="ALERT">Urgent alert</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!isPlatform && properties.length > 1 && (
            <label className="space-y-1.5">
              <span className={labelClass}>Property</span>
              <select value={targetPropertyId} onChange={(e) => setTargetPropertyId(e.target.value)} className={selectClass}>
                <option value="">All properties</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1.5">
            <span className={labelClass}>Stop showing after (optional)</span>
            <input type="date" min={minExpiry} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={fieldStyles} />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className={labelClass}>{t('title') || 'Title'}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Pool closed for cleaning on Friday"
            maxLength={100}
            className={fieldStyles}
          />
        </label>

        <label className="block space-y-1.5">
          <span className="flex items-baseline justify-between">
            <span className={labelClass}>{t('message') || 'Message'}</span>
            <span className="text-2xs tabular-nums text-slate-400">{message.length}/500</span>
          </span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What should people know?"
            rows={4}
            maxLength={500}
            className={`${fieldStyles} h-auto resize-none rounded-2xl py-2.5`}
          />
        </label>

        <div className="flex justify-end">
          <button type="submit" disabled={isPending || !title.trim() || !message.trim()} className={buttonStyles.primary}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
            {isPlatform ? 'Send to all organizations' : 'Send to team'}
          </button>
        </div>
      </form>

      {/* Live preview: how the message will look in the notification bell. */}
      <aside aria-label="Preview" className="border-t border-slate-100 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/40 lg:border-l lg:border-t-0">
        <p className="mb-3 text-xs font-semibold text-slate-500 dark:text-slate-400">Preview</p>
        <div className="flex gap-3 rounded-2xl bg-white p-3 shadow-[0_1px_3px_rgba(15,23,42,0.07)] dark:bg-slate-900">
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              isAlert ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
            }`}
          >
            {isAlert ? <AlertTriangle className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{title || 'Your title'}</p>
            <p className="mt-0.5 line-clamp-4 break-words text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {message || 'Your message appears here.'}
            </p>
            <p className="mt-2 text-2xs text-slate-400">
              To: {audienceLabel[targetRole]}
              {targetPropertyId && `, ${properties.find((p) => p.id === targetPropertyId)?.name ?? ''}`}
              {expiresOn && `. Hidden after ${new Date(`${expiresOn}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
