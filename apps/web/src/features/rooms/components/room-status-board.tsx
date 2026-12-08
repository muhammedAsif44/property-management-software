'use client';

import React, { useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { BedDouble, PackageSearch } from 'lucide-react';
import { Modal, buttonStyles, panelStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { useUpdateUnitStatusMutation } from '@/features/housekeeping/api/use-housekeeping';
import { useLostFoundQuery } from '@/features/housekeeping/api/use-lost-found';
import type { RoomUnit } from '@/features/housekeeping/services/housekeeping.service';
import { LogLostItemDialog } from './lost-found-panel';

type Occupancy = 'vacant' | 'arriving' | 'occupied' | 'departing' | 'blocked';
type Clean = RoomUnit['cleanlinessStatus'];

const OCCUPANCY: Record<Occupancy, { label: string; bar: string; text: string }> = {
  vacant: { label: 'Vacant', bar: 'bg-slate-300 dark:bg-slate-600', text: 'text-slate-600 dark:text-slate-300' },
  arriving: { label: 'Arriving today', bar: 'bg-sky-500', text: 'text-sky-700 dark:text-sky-300' },
  occupied: { label: 'Occupied', bar: 'bg-emerald-600', text: 'text-emerald-800 dark:text-emerald-300' },
  departing: { label: 'Leaving today', bar: 'bg-amber-500', text: 'text-amber-800 dark:text-amber-300' },
  blocked: { label: 'Out of order', bar: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-300' },
};

const CLEAN: Record<Clean, { label: string; chip: string }> = {
  CLEAN: { label: 'Clean', chip: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  INSPECTED: { label: 'Inspected', chip: 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300' },
  DIRTY: { label: 'Needs cleaning', chip: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  OUT_OF_ORDER: { label: 'Out of order', chip: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300' },
};

type Filter = 'all' | 'ready' | 'dirty' | Occupancy;

const localDay = (d: Date | string) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

type Stay = NonNullable<RoomUnit['todayBookings']>[number];

/**
 * Occupancy for today, from the stays the units API returns for today:
 * a guest in house wins (leaving today if their check-out is today or past), then an arrival due.
 */
function occupancyOf(unit: RoomUnit, today: string): { occ: Occupancy; stay?: Stay } {
  const stays = unit.todayBookings ?? [];
  const inHouse = stays.find((s) => s.status === 'CHECKED_IN');
  const due = stays.find((s) => s.status === 'CONFIRMED');
  if (inHouse) return { occ: inHouse.checkOutDate.slice(0, 10) <= today ? 'departing' : 'occupied', stay: inHouse };
  if (unit.cleanlinessStatus === 'OUT_OF_ORDER') return { occ: 'blocked' };
  if (due) return { occ: 'arriving', stay: due };
  return { occ: 'vacant' };
}

export function RoomStatusBoard({
  units,
  propertyId,
  isLoading,
}: {
  units: RoomUnit[];
  propertyId?: string;
  isLoading?: boolean;
}) {
  const toast = useToast();
  const updateStatus = useUpdateUnitStatusMutation();
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<RoomUnit | null>(null);
  const [logFor, setLogFor] = useState<RoomUnit | null>(null);
  const today = localDay(new Date());

  const { data: lostFound } = useLostFoundQuery(propertyId, 'STORED');
  const keptByRoom = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of lostFound?.items ?? []) if (i.roomUnitId) m.set(i.roomUnitId, (m.get(i.roomUnitId) ?? 0) + 1);
    return m;
  }, [lostFound]);

  const rows = useMemo(
    () =>
      units
        .map((u) => ({ unit: u, ...occupancyOf(u, today) }))
        .sort((a, b) => a.unit.unitNumber.localeCompare(b.unit.unitNumber, undefined, { numeric: true })),
    [units, today],
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, ready: 0, dirty: 0, vacant: 0, arriving: 0, occupied: 0, departing: 0, blocked: 0 };
    for (const r of rows) {
      c[r.occ]++;
      if (r.occ === 'vacant' && (r.unit.cleanlinessStatus === 'CLEAN' || r.unit.cleanlinessStatus === 'INSPECTED')) c.ready++;
      if (r.unit.cleanlinessStatus === 'DIRTY') c.dirty++;
    }
    return c;
  }, [rows]);

  const visible = rows.filter((r) =>
    filter === 'all'
      ? true
      : filter === 'ready'
        ? r.occ === 'vacant' && (r.unit.cleanlinessStatus === 'CLEAN' || r.unit.cleanlinessStatus === 'INSPECTED')
        : filter === 'dirty'
          ? r.unit.cleanlinessStatus === 'DIRTY'
          : r.occ === filter,
  );

  const byFloor = useMemo(() => {
    const m = new Map<string, typeof visible>();
    for (const r of visible) {
      const key = r.unit.floor?.trim() || '';
      m.set(key, [...(m.get(key) ?? []), r]);
    }
    return [...m.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  }, [visible]);

  const setClean = (unit: RoomUnit, status: Clean) => {
    updateStatus.mutate(
      { unitId: unit.id, status },
      {
        onSuccess: () => toast.success(`Room ${unit.unitNumber}: ${CLEAN[status].label.toLowerCase()}.`),
      },
    );
    setSelected(null);
  };

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All rooms' },
    { id: 'ready', label: 'Ready to sell' },
    { id: 'dirty', label: 'Needs cleaning' },
    { id: 'arriving', label: 'Arriving' },
    { id: 'occupied', label: 'Occupied' },
    { id: 'departing', label: 'Leaving' },
    { id: 'blocked', label: 'Out of order' },
  ];

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
        ))}
      </div>
    );
  }

  if (units.length === 0) {
    return (
      <div className={`flex flex-col items-center gap-2 p-10 text-center ${panelStyles}`}>
        <BedDouble className="h-7 w-7 text-slate-300" aria-hidden="true" />
        <p className="text-sm font-semibold">No rooms yet</p>
        <p className="text-xs text-slate-500">Add rooms in the Rooms directory tab to see their status here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter chips double as the live count summary. */}
      <div role="group" aria-label="Filter rooms" className="flex flex-wrap gap-2">
        {chips.map((c) => {
          const on = filter === c.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(c.id)}
              className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                on ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {c.label}
              <span className={`tabular-nums ${on ? 'text-emerald-100' : 'text-slate-400'}`}>{counts[c.id]}</span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className={`p-8 text-center text-sm text-slate-500 ${panelStyles}`}>No room matches this filter.</p>
      ) : (
        byFloor.map(([floor, list]) => (
          <section key={floor || 'none'} aria-label={floor ? `Floor ${floor}` : 'Rooms without a floor'}>
            <h3 className="mb-2 text-xs font-semibold text-slate-500">{floor ? `Floor ${floor}` : 'No floor set'}</h3>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {list.map(({ unit, occ, stay }) => {
                const kept = keptByRoom.get(unit.id) ?? 0;
                const guest = stay?.guest?.fullName;
                return (
                  <li key={unit.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(unit)}
                      aria-label={`Room ${unit.unitNumber}. ${OCCUPANCY[occ].label}. ${CLEAN[unit.cleanlinessStatus].label}.${kept ? ` ${kept} found item kept.` : ''}`}
                      className="relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl bg-white p-3 pl-4 text-left shadow-[0_1px_3px_rgba(15,23,42,0.07)] hover:shadow-[0_4px_14px_-4px_rgba(15,23,42,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:bg-slate-900"
                    >
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${OCCUPANCY[occ].bar}`} />
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-lg font-bold tabular-nums leading-none text-slate-900 dark:text-slate-100">{unit.unitNumber}</span>
                        {kept > 0 && (
                          <span title={`${kept} found item kept`} className="inline-flex items-center gap-0.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                            <PackageSearch className="h-3 w-3" aria-hidden="true" />
                            {kept}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 truncate text-[11px] text-slate-500">{unit.roomType?.name}</span>
                      <span className={`mt-2 truncate text-xs font-semibold ${OCCUPANCY[occ].text}`}>{guest || OCCUPANCY[occ].label}</span>
                      <span className={`mt-1.5 w-fit rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${CLEAN[unit.cleanlinessStatus].chip}`}>
                        {CLEAN[unit.cleanlinessStatus].label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <p className="text-[11px] text-slate-400">Occupancy comes from each room&apos;s latest booking. Coloured bar: grey vacant, blue arriving, green occupied, amber leaving, red out of order.</p>

      {selected && (
        <Modal open onOpenChange={(o) => !o && setSelected(null)} title={`Room ${selected.unitNumber}`} description={selected.roomType?.name}>
          <RoomQuickActions
            unit={selected}
            occ={occupancyOf(selected, today).occ}
            kept={keptByRoom.get(selected.id) ?? 0}
            busy={updateStatus.isPending}
            onSet={(s) => setClean(selected, s)}
            onLog={() => {
              setLogFor(selected);
              setSelected(null);
            }}
          />
        </Modal>
      )}
      <LogLostItemDialog open={!!logFor} onOpenChange={(o) => !o && setLogFor(null)} propertyId={propertyId} rooms={units} room={logFor} />
    </div>
  );
}

function RoomQuickActions({
  unit,
  occ,
  kept,
  busy,
  onSet,
  onLog,
}: {
  unit: RoomUnit;
  occ: Occupancy;
  kept: number;
  busy: boolean;
  onSet: (s: Clean) => void;
  onLog: () => void;
}) {
  const b = occupancyOf(unit, localDay(new Date())).stay;
  const statuses: Clean[] = ['CLEAN', 'INSPECTED', 'DIRTY', 'OUT_OF_ORDER'];
  return (
    <div className="space-y-4 text-[13px]">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <dt className="text-slate-500">Now</dt>
        <dd className={`font-semibold ${OCCUPANCY[occ].text}`}>{OCCUPANCY[occ].label}</dd>
        {b?.guest?.fullName && (
          <>
            <dt className="text-slate-500">Guest</dt>
            <dd className="font-semibold">{b.guest.fullName}</dd>
          </>
        )}
        <dt className="text-slate-500">Last cleaned</dt>
        <dd>
          {unit.lastCleanedAt
            ? `${formatDistanceToNow(new Date(unit.lastCleanedAt), { addSuffix: true })}${unit.lastCleanedBy ? `, ${unit.lastCleanedBy}` : ''}`
            : 'Not recorded yet'}
        </dd>
        {unit.notes && (
          <>
            <dt className="text-slate-500">Note</dt>
            <dd>{unit.notes}</dd>
          </>
        )}
        {kept > 0 && (
          <>
            <dt className="text-slate-500">Found items</dt>
            <dd>{kept} kept safe</dd>
          </>
        )}
      </dl>

      <div>
        <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Set cleaning status</p>
        <div className="grid grid-cols-2 gap-2">
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy || s === unit.cleanlinessStatus}
              onClick={() => onSet(s)}
              aria-pressed={s === unit.cleanlinessStatus}
              className={`h-11 cursor-pointer rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-default ${
                s === unit.cleanlinessStatus ? `${CLEAN[s].chip} ring-1 ring-inset ring-current` : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700'
              }`}
            >
              {CLEAN[s].label}
            </button>
          ))}
        </div>
      </div>

      <button type="button" className={`${buttonStyles.outline} w-full`} onClick={onLog}>
        <PackageSearch className="h-3.5 w-3.5" aria-hidden="true" /> Log an item found in this room
      </button>
    </div>
  );
}
