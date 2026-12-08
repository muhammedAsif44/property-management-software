/**
 * Single source of truth for where each booking is drawn on the room calendar.
 * Pure, with no runtime imports, so it can be tested directly.
 */

export interface CalendarStay {
  id: string;
  roomId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
}

export type CalendarCell<T> = { booking: T; nights: number; covered?: false } | { covered: true };

export type CalendarRow<T> = Record<string, CalendarCell<T>>;

export interface CalendarModel<T> {
  /** Cells by room unit id, then date. */
  units: Record<string, CalendarRow<T>>;
  /** Rows by room type id for stays that have no usable room. */
  unassigned: Record<string, CalendarRow<T>[]>;
}

function place<T extends CalendarStay>(row: CalendarRow<T>, booking: T, nights: string[]): boolean {
  if (nights.some((d) => row[d])) return false;
  row[nights[0]] = { booking, nights: nights.length };
  for (const d of nights.slice(1)) row[d] = { covered: true };
  return true;
}

export function buildCalendarModel<T extends CalendarStay>(
  roomTypes: { id: string; rooms: { id: string }[] }[],
  dates: string[],
  stays: T[],
): CalendarModel<T> {
  const model: CalendarModel<T> = { units: {}, unassigned: {} };
  const ordered = [...stays].sort((a, b) => a.checkIn.localeCompare(b.checkIn));

  for (const roomType of roomTypes) {
    for (const room of roomType.rooms) model.units[room.id] = {};
    const lanes: CalendarRow<T>[] = [];
    model.unassigned[roomType.id] = lanes;

    for (const stay of ordered) {
      if (stay.roomTypeId !== roomType.id) continue;
      // The check-out day is not an occupied night.
      const nights = dates.filter((d) => d >= stay.checkIn && d < stay.checkOut);
      if (nights.length === 0) continue;

      const unitRow = roomType.rooms.some((r) => r.id === stay.roomId)
        ? model.units[stay.roomId]
        : undefined;
      if (unitRow && place(unitRow, stay, nights)) continue;

      if (!lanes.some((lane) => place(lane, stay, nights))) {
        const lane: CalendarRow<T> = {};
        place(lane, stay, nights);
        lanes.push(lane);
      }
    }
  }

  return model;
}
