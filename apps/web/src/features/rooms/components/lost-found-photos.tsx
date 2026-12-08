'use client';

import React, { useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { Modal, buttonStyles } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import {
  LostFoundItem,
  MAX_LOST_FOUND_PHOTOS,
  useAddLostFoundPhotoMutation,
  useLostFoundPhotosQuery,
  useRemoveLostFoundPhotoMutation,
} from '@/features/housekeeping/api/use-lost-found';

const MAX_SIDE = 1280;
const MAX_BYTES = 450 * 1024;

/** Shrink a camera photo to at most 1280px and about 450 KB, as a JPEG data URL. */
export async function shrinkImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Pick an image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('This photo could not be read. Try a JPEG or PNG.'));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot prepare photos.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.78, 0.65, 0.5, 0.38]) {
      const data = canvas.toDataURL('image/jpeg', q);
      if ((data.length - data.indexOf(',') - 1) * 0.75 <= MAX_BYTES) return data;
    }
    throw new Error('This photo is too detailed to send. Try another.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Choose or take photos before an item is saved. Holds them as small data URLs. */
export function PhotoPicker({ photos, onChange }: { photos: string[]; onChange: (p: string[]) => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const left = MAX_LOST_FOUND_PHOTOS - photos.length;

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const next = [...photos];
    for (const f of Array.from(files).slice(0, left)) {
      try {
        next.push(await shrinkImage(f));
      } catch (err: any) {
        toast.error(err?.message || 'A photo could not be added.');
      }
    }
    if (files.length > left) toast.error(`Up to ${MAX_LOST_FOUND_PHOTOS} photos per item.`);
    onChange(next);
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((p, i) => (
        <span key={i} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p} alt={`Photo ${i + 1}`} className="h-16 w-16 rounded-xl object-cover" />
          <button
            type="button"
            aria-label={`Remove photo ${i + 1}`}
            onClick={() => onChange(photos.filter((_, j) => j !== i))}
            className="absolute -right-1.5 -top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-slate-900 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      {left > 0 && (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={`${buttonStyles.outline} !h-16 !rounded-xl`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
          {photos.length ? 'Add another' : 'Add photo'}
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => pick(e.target.files)} />
    </div>
  );
}

/** See, add and remove the photos of a saved item. */
export function ItemPhotosDialog({ item, onClose }: { item: LostFoundItem | null; onClose: () => void }) {
  const toast = useToast();
  const { data: photos, isLoading, isError } = useLostFoundPhotosQuery(item?.id);
  const add = useAddLostFoundPhotoMutation();
  const remove = useRemoveLostFoundPhotoMutation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<string | null>(null);
  if (!item) return null;
  const left = MAX_LOST_FOUND_PHOTOS - (photos?.length ?? 0);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const f of Array.from(files).slice(0, left)) {
      try {
        await add.mutateAsync({ itemId: item.id, dataUrl: await shrinkImage(f) });
      } catch (err: any) {
        toast.error(err?.message || 'A photo was not saved.');
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Photos: ${item.description}`} description="Photos help the guest confirm the item is theirs.">
      <div className="space-y-4">
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading photos...
          </p>
        ) : isError ? (
          <p role="alert" className="text-sm text-rose-600">Could not load the photos.</p>
        ) : (photos ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No photos yet.</p>
        ) : big ? (
          <button type="button" onClick={() => setBig(null)} className="block w-full cursor-zoom-out" aria-label="Back to all photos">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={big} alt={item.description} className="max-h-[60vh] w-full rounded-2xl object-contain" />
          </button>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {photos!.map((p, i) => (
              <li key={p.id} className="relative">
                <button type="button" onClick={() => setBig(p.dataUrl)} className="block w-full cursor-zoom-in" aria-label={`View photo ${i + 1} larger`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.dataUrl} alt={`${item.description}, photo ${i + 1}`} className="aspect-square w-full rounded-2xl object-cover" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove photo ${i + 1}`}
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(
                      { itemId: item.id, photoId: p.id },
                      { onSuccess: () => toast.success('Photo removed'), onError: (err: any) => toast.error(err?.message || 'Not removed.') },
                    )
                  }
                  className="absolute right-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-slate-900/80 text-white hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{left > 0 ? `${left} more allowed` : `Up to ${MAX_LOST_FOUND_PHOTOS} photos per item`}</span>
          <span className="flex gap-2">
            <button type="button" className={buttonStyles.ghost} onClick={onClose}>
              Done
            </button>
            {left > 0 && (
              <button type="button" className={buttonStyles.primary} disabled={busy} onClick={() => input.current?.click()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Camera className="h-3.5 w-3.5" aria-hidden="true" />}
                Add photo
              </button>
            )}
          </span>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
      </div>
    </Modal>
  );
}
