'use client';

import React from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronRight, X } from 'lucide-react';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

export const buttonStyles = {
  primary: `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`,
  outline: `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`,
  ghost: `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 ${FOCUS}`,
  danger: `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 ${FOCUS}`,
};

export const fieldStyles = `h-10 w-full rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 ${FOCUS}`;

export const panelStyles = 'rounded-3xl bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.07)]';

/** A titled panel holding one setting per line. */
export function SettingsPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`overflow-hidden ${panelStyles}`}>
      <h2 className="px-5 pb-1 pt-4 text-xs font-semibold text-slate-400">{title}</h2>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">{children}</div>
    </section>
  );
}

interface SettingRowProps {
  icon: React.ElementType;
  title: string;
  description: string;
  value?: string;
  href?: string;
  onOpen?: () => void;
  control?: React.ReactNode;
}

/** One setting: what it is on the left, its value or control on the right. */
export function SettingRow({ icon: Icon, title, description, value, href, onOpen, control }: SettingRowProps) {
  const body = (
    <>
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">{description}</span>
      </span>
    </>
  );

  if (!href && !onOpen) {
    return (
      <div className="flex flex-wrap items-center gap-4 px-5 py-4 sm:flex-nowrap">
        {body}
        <div className="flex shrink-0 items-center gap-2">{control}</div>
      </div>
    );
  }

  const rowClass = `group flex w-full cursor-pointer items-center gap-4 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 ${FOCUS}`;
  const tail = (
    <>
      {value && <span className="shrink-0 text-xs font-medium tabular-nums text-slate-500">{value}</span>}
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-emerald-700" />
    </>
  );

  return href ? (
    <Link href={href} className={rowClass}>
      {body}
      {tail}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={rowClass}>
      {body}
      {tail}
    </button>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-slate-900/50" />
        <Dialog.Content
          {...(!description && { 'aria-describedby': undefined })}
          className="fixed left-1/2 top-1/2 z-[110] max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-xs leading-relaxed text-slate-500">{description}</Dialog.Description>}
            </div>
            <Dialog.Close aria-label="Close" className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 ${FOCUS}`}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

export function MenuContent({ children, align = 'end', className = 'w-56' }: { children: React.ReactNode; align?: 'start' | 'end'; className?: string }) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        sideOffset={6}
        collisionPadding={12}
        className={`z-[120] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl ${className}`}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export const menuItemStyles =
  'flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40';
