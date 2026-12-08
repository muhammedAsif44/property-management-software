'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { formatDistanceToNow, format } from 'date-fns';
import { Camera, Loader2, PackageSearch, Plus, Search } from 'lucide-react';
import { Modal, buttonStyles, fieldStyles, panelStyles } from '@/components/ui/panel';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import {
  LOST_FOUND_CATEGORIES,
  LostFoundItem,
  LostFoundStatus,
  useAddLostFoundPhotoMutation,
  useCreateLostFoundMutation,
  useLostFoundQuery,
  useUpdateLostFoundMutation,
} from '@/features/housekeeping/api/use-lost-found';
import type { RoomUnit } from '@/features/housekeeping/services/housekeeping.service';
import { ItemPhotosDialog, PhotoPicker } from './lost-found-photos';

const label = 'block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';
const STATUS_TONE: Record<LostFoundStatus, string> = {
  STORED: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  RETURNED: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  DISPOSED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};
const STATUS_LABEL: Record<LostFoundStatus, string> = { STORED: 'Kept safe', RETURNED: 'Returned', DISPOSED: 'Disposed' };

/** Log an item found in a room. `room` pre-selects the room when opened from a room tile. */
export function LogLostItemDialog({
  open,
  onOpenChange,
  propertyId,
  rooms,
  room,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  propertyId?: string;
  rooms: RoomUnit[];
  room?: RoomUnit | null;
}) {
  const toast = useToast();
  const create = useCreateLostFoundMutation();
  const addPhoto = useAddLostFoundPhotoMutation();
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const empty = { roomUnitId: '', description: '', category: '', storageLocation: '', foundByName: '', guestName: '', guestPhone: '', notes: '' };
  const [form, setForm] = useState(empty);

  useEffect(() => {
    if (open) {
      setForm({ ...empty, roomUnitId: room?.id ?? '' });
      setPhotos([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, room?.id]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const sortedRooms = useMemo(() => [...rooms].sort((a, b) => a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true })), [rooms]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.description.trim().length < 2) return toast.error('Describe the item.');
    create.mutate(
      {
        propertyId,
        roomUnitId: form.roomUnitId || undefined,
        description: form.description.trim(),
        category: form.category || undefined,
        storageLocation: form.storageLocation.trim() || undefined,
        foundByName: form.foundByName.trim() || undefined,
        guestName: form.guestName.trim() || undefined,
        guestPhone: form.guestPhone.trim() || undefined,
        notes: form.notes.trim() || undefined,
      },
      {
        onSuccess: async (item) => {
          // Photos go up one by one after the item exists; a failed photo does not undo the item.
          let failed = 0;
          if (item?.id && photos.length) {
            setSaving(true);
            for (const dataUrl of photos) {
              try {
                await addPhoto.mutateAsync({ itemId: item.id, dataUrl });
              } catch {
                failed++;
              }
            }
            setSaving(false);
          }
          toast.success(
            item?.guestName ? `Logged. It is linked to ${item.guestName}'s stay.` : 'Item logged.',
            'Lost and found',
          );
          if (failed) toast.error(`${failed} photo${failed > 1 ? 's were' : ' was'} not saved. Add ${failed > 1 ? 'them' : 'it'} again from the list.`);
          onOpenChange(false);
        },
        onError: (err: any) => toast.error(err?.message || 'The item was not logged.'),
      },
    );
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={room ? `Item found in room ${room.unitNumber}` : 'Log a found item'}
      description="If you pick a room, the guest from the last stay in it is filled in for you."
    >
      <form onSubmit={submit} className="space-y-3">
        <label className={label}>
          What was found
          <input required autoFocus minLength={2} maxLength={200} value={form.description} onChange={set('description')} placeholder="Black Samsung phone with a blue cover" className={`${fieldStyles} font-normal`} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Room
            <select value={form.roomUnitId} onChange={set('roomUnitId')} className={`${fieldStyles} font-normal`}>
              <option value="">Not in a room</option>
              {sortedRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.unitNumber} {r.roomType?.name ? `(${r.roomType.name})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Type
            <select value={form.category} onChange={set('category')} className={`${fieldStyles} font-normal`}>
              <option value="">Choose</option>
              {LOST_FOUND_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Kept where
            <input maxLength={80} value={form.storageLocation} onChange={set('storageLocation')} placeholder="Front desk locker 2" className={`${fieldStyles} font-normal`} />
          </label>
          <label className={label}>
            Found by
            <input maxLength={80} value={form.foundByName} onChange={set('foundByName')} placeholder="Housekeeper's name" className={`${fieldStyles} font-normal`} />
          </label>
        </div>
        <div className={label}>
          Photos (optional)
          <PhotoPicker photos={photos} onChange={setPhotos} />
        </div>
        <details className="rounded-2xl bg-slate-50 px-4 py-2 text-xs dark:bg-slate-800/50">
          <summary className="cursor-pointer py-1 font-semibold text-slate-600 dark:text-slate-300">Guest and notes (optional)</summary>
          <div className="mt-2 grid grid-cols-2 gap-3 pb-2">
            <label className={label}>
              Guest name
              <input maxLength={80} value={form.guestName} onChange={set('guestName')} className={`${fieldStyles} font-normal`} />
            </label>
            <label className={label}>
              Guest phone
              <input type="tel" maxLength={20} value={form.guestPhone} onChange={set('guestPhone')} className={`${fieldStyles} font-normal`} />
            </label>
            <label className={`${label} col-span-2`}>
              Notes
              <textarea rows={2} maxLength={1000} value={form.notes} onChange={set('notes')} className={`${fieldStyles} h-auto resize-none rounded-2xl py-2 font-normal`} />
            </label>
          </div>
        </details>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.ghost} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={create.isPending || saving}>
            {(create.isPending || saving) && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving photos...' : 'Log item'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CloseItemDialog({ item, onClose }: { item: LostFoundItem | null; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateLostFoundMutation();
  const [outcome, setOutcome] = useState<'RETURNED' | 'DISPOSED'>('RETURNED');
  const [returnedTo, setReturnedTo] = useState('');
  useEffect(() => {
    if (item) {
      setOutcome('RETURNED');
      setReturnedTo(item.guestName ?? '');
    }
  }, [item]);
  if (!item) return null;

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Close: ${item.description}`} description="Record what happened to the item.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            { id: item.id, status: outcome, ...(outcome === 'RETURNED' && { returnedTo: returnedTo.trim() }) },
            {
              onSuccess: () => {
                toast.success(outcome === 'RETURNED' ? `Returned to ${returnedTo.trim()}.` : 'Marked as disposed.');
                onClose();
              },
              onError: (err: any) => toast.error(err?.message || 'Not saved.'),
            },
          );
        }}
      >
        <SegmentedTabs<'RETURNED' | 'DISPOSED'>
          label="Outcome"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'RETURNED', label: 'Returned to owner' },
            { value: 'DISPOSED', label: 'Disposed or donated' },
          ]}
        />
        {outcome === 'RETURNED' && (
          <label className={label}>
            Returned to
            <input required maxLength={120} value={returnedTo} onChange={(e) => setReturnedTo(e.target.value)} placeholder="Name, and how (in person, courier)" className={`${fieldStyles} font-normal`} />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyles.ghost} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={update.isPending || (outcome === 'RETURNED' && !returnedTo.trim())}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Full lost-and-found log for the active property. */
export function LostFoundPanel({ propertyId, rooms }: { propertyId?: string; rooms: RoomUnit[] }) {
  const [status, setStatus] = useState<LostFoundStatus | ''>('STORED');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [closing, setClosing] = useState<LostFoundItem | null>(null);
  const [viewing, setViewing] = useState<LostFoundItem | null>(null);
  const update = useUpdateLostFoundMutation();
  const toast = useToast();

  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isLoading, isError, refetch, isFetching } = useLostFoundQuery(propertyId, status || undefined, debounced || undefined);
  const items = data?.items ?? [];
  const s = data?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedTabs<LostFoundStatus | ''>
          label="Show"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'STORED', label: `Kept safe${s ? ` (${s.stored})` : ''}` },
            { value: 'RETURNED', label: `Returned${s ? ` (${s.returned})` : ''}` },
            { value: 'DISPOSED', label: `Disposed${s ? ` (${s.disposed})` : ''}` },
            { value: '', label: 'All' },
          ]}
        />
        <div className="relative min-w-[14rem] flex-1 sm:max-w-xs">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item, room or guest" aria-label="Search lost and found" className={`${fieldStyles} !pl-10`} />
        </div>
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Updating" />}
        <button type="button" className={`${buttonStyles.primary} ml-auto`} onClick={() => setLogOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Log found item
        </button>
      </div>

      {isLoading ? (
        <Skeleton className="h-56 w-full rounded-3xl" />
      ) : isError ? (
        <div role="alert" className={`p-8 text-center text-sm ${panelStyles}`}>
          Could not load the lost and found log.{' '}
          <button type="button" className="font-semibold text-emerald-800 underline dark:text-emerald-300" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className={`flex flex-col items-center gap-2 p-10 text-center ${panelStyles}`}>
          <PackageSearch className="h-7 w-7 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-semibold">{debounced ? 'Nothing matches that search.' : status === 'STORED' ? 'Nothing is waiting to be collected.' : 'No items here.'}</p>
          <p className="text-xs text-slate-500">When housekeeping finds something in a room, log it here so the front desk can return it.</p>
        </div>
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 text-xs text-slate-400 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3 font-semibold">Item</th>
                <th className="px-5 py-3 font-semibold">Room</th>
                <th className="px-5 py-3 font-semibold">Found</th>
                <th className="px-5 py-3 font-semibold">Guest</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="px-5 py-3">
                    <p className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      {item.description}
                      <button
                        type="button"
                        onClick={() => setViewing(item)}
                        aria-label={item._count?.photos ? `See ${item._count.photos} photos of ${item.description}` : `Add a photo of ${item.description}`}
                        className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                          item._count?.photos
                            ? 'bg-sky-50 text-sky-800 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        {item._count?.photos ? item._count.photos : null}
                      </button>
                    </p>
                    <p className="text-xs text-slate-500">{[item.category, item.storageLocation && `Kept at ${item.storageLocation}`].filter(Boolean).join('. ')}</p>
                  </td>
                  <td className="px-5 py-3 tabular-nums">{item.roomUnit?.unitNumber ?? 'Not in a room'}</td>
                  <td className="whitespace-nowrap px-5 py-3">
                    <p title={format(new Date(item.foundAt), 'd MMM yyyy, HH:mm')}>{formatDistanceToNow(new Date(item.foundAt), { addSuffix: true })}</p>
                    <p className="text-xs text-slate-500">{item.foundByName || item.loggedByUser?.fullName || item.loggedByUser?.email}</p>
                  </td>
                  <td className="px-5 py-3">
                    <p>{item.guestName ?? 'Unknown'}</p>
                    {item.guestPhone && (
                      <a href={`tel:${item.guestPhone}`} className="text-xs text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">
                        {item.guestPhone}
                      </a>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_TONE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
                    {item.returnedTo && <p className="mt-1 text-xs text-slate-500">To {item.returnedTo}</p>}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {item.status === 'STORED' ? (
                      <button type="button" className={buttonStyles.outline} onClick={() => setClosing(item)}>
                        Close item
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={buttonStyles.ghost}
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({ id: item.id, status: 'STORED' }, { onSuccess: () => toast.success('Moved back to kept safe.') })
                        }
                      >
                        Reopen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LogLostItemDialog open={logOpen} onOpenChange={setLogOpen} propertyId={propertyId} rooms={rooms} />
      <CloseItemDialog item={closing} onClose={() => setClosing(null)} />
      <ItemPhotosDialog item={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
