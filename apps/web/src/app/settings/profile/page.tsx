'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Mail } from 'lucide-react';
import { SettingsShell } from '@/components/settings/settings-shell';
import { Modal, SettingRow, SettingsPanel, buttonStyles, fieldStyles, panelStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { authService } from '@/features/auth';
import { usePermissions } from '@/lib/permissions/use-permissions';

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
      {label}
      <input required className={fieldStyles} {...props} />
    </label>
  );
}

export default function ProfilePage() {
  const toast = useToast();
  const client = useQueryClient();
  const { roleName } = usePermissions();
  const { data } = useQuery({ queryKey: ['auth', 'profile'], queryFn: () => authService.getProfile(), staleTime: 600000 });
  const user = data?.user || data?.data?.user || data;
  const name: string = user?.owner?.fullName || user?.fullName || user?.email || '';

  const [dialog, setDialog] = useState<'password' | 'email' | null>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const shownName: string = nameDraft ?? (user?.owner?.fullName || (user?.needsName ? '' : user?.fullName) || '');
  const shownPhone: string = phoneDraft ?? (user?.phone || user?.owner?.whatsappNumber || '');
  const detailsChanged = nameDraft !== null || phoneDraft !== null;

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    const fullName = shownName.trim().replace(/\s+/g, ' ');
    if (fullName.length < 2) {
      toast.error('Enter your name (2 letters or more).');
      return;
    }
    setSavingName(true);
    try {
      await authService.updateProfile({ fullName, phone: shownPhone.trim() });
      await client.invalidateQueries({ queryKey: ['auth', 'profile'] });
      setNameDraft(null);
      setPhoneDraft(null);
      toast.success('Profile saved');
    } catch (error: any) {
      toast.error(error?.message || 'Your details were not saved.');
    } finally {
      setSavingName(false);
    }
  };

  const open = (kind: 'password' | 'email') => {
    setCurrent('');
    setNext(kind === 'email' ? user?.email ?? '' : '');
    setRepeat('');
    setDialog(kind);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (dialog === 'password' && next !== repeat) {
      toast.error('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      if (dialog === 'password') {
        await authService.changePassword({ currentPassword: current, newPassword: next });
        toast.success('Password changed');
      } else {
        await authService.changeEmail({ password: current, newEmail: next });
        toast.success('Email changed');
        client.invalidateQueries({ queryKey: ['auth', 'profile'] });
      }
      setDialog(null);
    } catch (error: any) {
      toast.error(error?.message || 'Could not save. Check your current password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsShell title="My profile" description="Your sign-in details.">
      <div className="max-w-3xl space-y-5">
        <div className={`flex items-center gap-4 p-5 ${panelStyles}`}>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-lg font-bold text-white">
            {name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-slate-900 dark:text-slate-100">{name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
            <p className="mt-1 text-xs font-semibold capitalize text-emerald-800 dark:text-emerald-300">
              {roleName ?? String(user?.role ?? '').replace(/_/g, ' ').toLowerCase()}
            </p>
          </div>
        </div>

        <form onSubmit={saveDetails} className={`space-y-4 p-5 ${panelStyles}`}>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Your details</h2>
            <p className="text-xs text-slate-500">Your team sees this name on bookings, payments and room cleaning.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" autoComplete="name" minLength={2} maxLength={80} value={shownName} onChange={(e) => setNameDraft(e.target.value)} placeholder="Rahul Nair" />
            <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Phone (optional)
              <input type="tel" autoComplete="tel" maxLength={20} value={shownPhone} onChange={(e) => setPhoneDraft(e.target.value)} placeholder="+91 98470 00000" className={fieldStyles} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            {detailsChanged && (
              <button type="button" className={buttonStyles.ghost} onClick={() => { setNameDraft(null); setPhoneDraft(null); }}>
                Undo
              </button>
            )}
            <button type="submit" className={buttonStyles.primary} disabled={!detailsChanged || savingName}>
              {savingName ? 'Saving' : 'Save details'}
            </button>
          </div>
        </form>

        <SettingsPanel title="Sign-in and security">
          <SettingRow icon={KeyRound} title="Password" description="Change the password you sign in with." onOpen={() => open('password')} />
          <SettingRow icon={Mail} title="Email" description="Change the email you sign in with." onOpen={() => open('email')} />
        </SettingsPanel>
      </div>

      <Modal open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} title={dialog === 'email' ? 'Change email' : 'Change password'}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          {dialog === 'email' ? (
            <Field label="New email" type="email" autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} />
          ) : (
            <>
              <Field label="New password (8 characters or more)" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
              <Field label="New password again" type="password" autoComplete="new-password" minLength={8} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={buttonStyles.ghost} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="submit" className={buttonStyles.primary} disabled={busy}>
              {busy ? 'Saving' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </SettingsShell>
  );
}
