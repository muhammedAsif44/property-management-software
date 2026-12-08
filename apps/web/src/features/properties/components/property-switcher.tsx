'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { Check, ChevronDown, Loader2, MapPin, Plus, Search, Settings2 } from 'lucide-react';
import { PropertyItem, propertyService } from '../services/property.service';
import { usePropertyStore } from '../store/use-property-store';
import { useMyPropertiesQuery, useSwitchPropertyMutation } from '../api/use-properties';
import { propertyKeys } from '../api/property-keys';
import { authService } from '@/features/auth';
import { useToast } from '@/components/ui/toast';
import { getQueryClient } from '@/lib/react-query';
import { Modal, buttonStyles, fieldStyles } from '@/components/ui/panel';

/* Each property gets its own steady colour, so branches are told apart at a glance. */
const SWATCHES = [
  'bg-emerald-800 text-white',
  'bg-sky-700 text-white',
  'bg-amber-600 text-white',
  'bg-rose-700 text-white',
  'bg-violet-700 text-white',
  'bg-teal-600 text-white',
];
const swatchFor = (id = '') => SWATCHES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % SWATCHES.length];
const initialsOf = (name = '') =>
  name
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';
const placeOf = (p?: PropertyItem | null) => [p?.city, p?.state].filter(Boolean).join(', ');
const isLive = (p?: PropertyItem | null) => p?.status === 'ACTIVE';

function PropertyMark({ property, size = 'md' }: { property?: PropertyItem | null; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'h-7 w-7 rounded-lg text-[10px]' : 'h-8 w-8 rounded-[10px] text-[11px]';
  if (property?.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={property.logoUrl} alt="" className={`${box} shrink-0 bg-white object-cover ring-1 ring-slate-200 dark:ring-slate-700`} />;
  }
  return (
    <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center font-bold tracking-wide ${swatchFor(property?.id)}`}>
      {initialsOf(property?.name)}
    </span>
  );
}

/**
 * Property (branch) switcher for the top bar.
 * A button shows the active property; it opens a list with search (when there are many),
 * full keyboard support (arrows, Enter, Escape), and owner actions to add or manage properties.
 */
export const PropertySwitcher: React.FC<{ onPropertyChange?: (prop: PropertyItem) => void }> = ({ onPropertyChange }) => {
  const toast = useToast();
  const { activeProperty, properties } = usePropertyStore(
    useShallow((s) => ({ activeProperty: s.activeProperty, properties: s.properties })),
  );
  const { isLoading, refetch } = useMyPropertiesQuery();
  const switchMutation = useSwitchPropertyMutation();
  const { data: profileData } = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authService.getProfile(),
    staleTime: 600000,
    retry: false,
  });
  const role: string = profileData?.user?.role || profileData?.data?.user?.role || '';
  const canAdd = role === 'OWNER' || role === 'SUPER_ADMIN';

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const showSearch = properties.length > 5;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? properties.filter((p) => `${p.name} ${p.city ?? ''} ${p.state ?? ''}`.toLowerCase().includes(q))
      : properties;
    // Active property first, then alphabetical.
    return [...list].sort((a, b) => (a.id === activeProperty?.id ? -1 : b.id === activeProperty?.id ? 1 : a.name.localeCompare(b.name)));
  }, [properties, query, activeProperty?.id]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // On open: reset, then focus search (or the list) so the keyboard works straight away.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
    requestAnimationFrame(() => (showSearch ? searchRef.current : listRef.current)?.focus());
  }, [open, showSearch]);

  useEffect(() => setCursor(0), [query]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const choose = (property: PropertyItem) => {
    if (property.id === activeProperty?.id) return close();
    switchMutation.mutate(property.id, {
      onSuccess: (res) => {
        onPropertyChange?.(res.activeProperty);
        toast.success(`Now working in ${property.name}.`);
      },
      onError: (err: any) => toast.error(err?.message || 'Could not switch property.'),
    });
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'Enter' && filtered[cursor]) {
      e.preventDefault();
      choose(filtered[cursor]);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (isLoading && properties.length === 0) {
    return (
      <div className="flex h-10 w-56 items-center gap-2.5 rounded-xl px-2" aria-busy="true">
        <span className="h-8 w-8 animate-pulse rounded-[10px] bg-slate-200 dark:bg-slate-800" />
        <span className="h-3 w-28 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const switching = switchMutation.isPending;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Property: ${activeProperty?.name ?? 'none selected'}. Switch property`}
        className={`group flex h-10 max-w-[16rem] cursor-pointer items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 text-left transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-slate-800/70 sm:max-w-[19rem] ${
          open ? 'bg-slate-100 dark:bg-slate-800/70' : ''
        }`}
      >
        <PropertyMark property={activeProperty} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold leading-tight text-slate-900 dark:text-slate-100">
            {activeProperty?.name ?? 'Choose a property'}
          </span>
          <span className="flex items-center gap-1.5 truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">
            <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${isLive(activeProperty) ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            <span className="truncate">{placeOf(activeProperty) || (isLive(activeProperty) ? 'Live' : 'Setting up')}</span>
          </span>
        </span>
        {switching ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" aria-label="Switching" />
        ) : (
          <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
      </button>

      {open && (
        <div
          onKeyDown={onKeyDown}
          className="absolute left-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_40px_-12px_rgba(15,23,42,0.35)] dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-baseline justify-between px-4 pb-2 pt-3">
            <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100">Switch property</p>
            <p className="text-[11px] text-slate-500">{properties.length} total</p>
          </div>

          {showSearch && (
            <div className="relative px-3 pb-2">
              <Search aria-hidden="true" className="pointer-events-none absolute left-6 top-[18px] h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or city"
                aria-label="Search properties"
                aria-controls={listId}
                aria-activedescendant={filtered[cursor] ? `${listId}-${filtered[cursor].id}` : undefined}
                className={`${fieldStyles} h-9 rounded-xl !pl-9 text-[13px]`}
              />
            </div>
          )}

          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={showSearch ? -1 : 0}
            aria-label="Properties"
            aria-activedescendant={filtered[cursor] ? `${listId}-${filtered[cursor].id}` : undefined}
            className="max-h-72 overflow-y-auto px-2 pb-2 focus:outline-none"
          >
            {filtered.length === 0 && (
              <li className="px-3 py-6 text-center text-xs text-slate-500">
                {properties.length === 0 ? 'No properties yet.' : 'No property matches that search.'}
              </li>
            )}
            {filtered.map((p, i) => {
              const active = p.id === activeProperty?.id;
              return (
                <li
                  key={p.id}
                  id={`${listId}-${p.id}`}
                  data-index={i}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => choose(p)}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 ${
                    i === cursor ? 'bg-slate-100 dark:bg-slate-800' : ''
                  }`}
                >
                  <PropertyMark property={p} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[13px] ${active ? 'font-bold' : 'font-semibold'} text-slate-900 dark:text-slate-100`}>{p.name}</span>
                    <span className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {placeOf(p) && <MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{placeOf(p) || 'No city set'}</span>
                      {!isLive(p) && <span className="ml-1 shrink-0 rounded-full bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">Setting up</span>}
                    </span>
                  </span>
                  {active && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />}
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-1 border-t border-slate-100 p-2 dark:border-slate-800">
            {canAdd && (
              <button
                type="button"
                onClick={() => {
                  close(false);
                  setAddOpen(true);
                }}
                className={`${buttonStyles.ghost} flex-1 justify-start rounded-xl`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add property
              </button>
            )}
            <Link href="/properties" onClick={() => close(false)} className={`${buttonStyles.ghost} flex-1 justify-start rounded-xl`}>
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" /> Manage properties
            </Link>
          </div>
        </div>
      )}

      <AddPropertyDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={(created) => {
          toast.success(`${created.name} added. You are now working in it.`);
          refetch();
        }}
      />
    </div>
  );
};

function AddPropertyDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (p: PropertyItem) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', city: '', state: '', address: '', currency: 'INR' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) return toast.error('Enter the property name.');
    if (usePropertyStore.getState().properties.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) {
      return toast.error('You already have a property with this name.');
    }
    setBusy(true);
    try {
      const res: any = await propertyService.createProperty({ ...form, name });
      const created: PropertyItem | undefined = res?.property || res?.data?.property;
      if (created) {
        const store = usePropertyStore.getState();
        const updated = [created, ...store.properties.filter((p) => p.id !== created.id)];
        store.setProperties(updated, created.id);
        store.setActiveProperty(created);
        const qc = getQueryClient();
        qc.setQueryData(propertyKeys.myProperties(), { properties: updated, total: updated.length });
        qc.setQueryData(propertyKeys.active(), { activeProperty: created });
        qc.invalidateQueries({ queryKey: propertyKeys.all });
        qc.invalidateQueries({ queryKey: ['analytics'] });
        onCreated(created);
      }
      setForm({ name: '', city: '', state: '', address: '', currency: 'INR' });
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'The property was not added.');
    } finally {
      setBusy(false);
    }
  };

  const label = 'block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add a property" description="A hotel, resort, villa or homestay. You can finish the details later.">
      <form onSubmit={submit} className="space-y-3">
        <label className={label}>
          Property name
          <input required minLength={2} maxLength={120} value={form.name} onChange={set('name')} placeholder="Sapphire Bay Resort" className={`${fieldStyles} font-normal`} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            City
            <input value={form.city} onChange={set('city')} placeholder="Kochi" className={`${fieldStyles} font-normal`} />
          </label>
          <label className={label}>
            State
            <input value={form.state} onChange={set('state')} placeholder="Kerala" className={`${fieldStyles} font-normal`} />
          </label>
        </div>
        <label className={label}>
          Street address
          <input value={form.address} onChange={set('address')} placeholder="Marine Drive" className={`${fieldStyles} font-normal`} />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={buttonStyles.ghost} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={busy}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Add property
          </button>
        </div>
      </form>
    </Modal>
  );
}
