'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { authService } from '@/features/auth';
import { Modal, buttonStyles, fieldStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';

const LATER_KEY = 'orvyn.namePrompt.later';

/**
 * Staff invited by email only have no name. After they sign in, ask once for the name their
 * team will see (on bookings, payments, room cleaning and the account menu).
 * "Later" hides it for this browser session; it returns next session until a name is saved.
 */
export function NamePrompt() {
  const client = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['auth', 'profile'], queryFn: () => authService.getProfile(), staleTime: 600000, retry: false });
  const user = data?.user || data?.data?.user || data;
  const [later, setLater] = useState(() => typeof window !== 'undefined' && sessionStorage.getItem(LATER_KEY) === '1');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const needsName = !!user?.id && user?.needsName === true && user?.role !== 'SUPER_ADMIN';
  if (!needsName || later) return null;

  const skip = () => {
    sessionStorage.setItem(LATER_KEY, '1');
    setLater(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullName = name.trim().replace(/\s+/g, ' ');
    if (fullName.length < 2) return toast.error('Enter at least 2 letters.');
    setBusy(true);
    try {
      await authService.updateProfile({ fullName });
      await client.invalidateQueries({ queryKey: ['auth', 'profile'] });
      toast.success(`Thanks, ${fullName.split(' ')[0]}.`);
    } catch (err: any) {
      toast.error(err?.message || 'Your name was not saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && skip()}
      title="What should your team call you?"
      description={`You signed in as ${user.email}. Your name appears on bookings, payments and room cleaning you record.`}
    >
      <form onSubmit={save} className="space-y-4">
        <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Full name
          <input
            autoFocus
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rahul Nair"
            className={`${fieldStyles} font-normal`}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyles.ghost} onClick={skip}>
            Later
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={busy || name.trim().length < 2}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Save name
          </button>
        </div>
      </form>
    </Modal>
  );
}
