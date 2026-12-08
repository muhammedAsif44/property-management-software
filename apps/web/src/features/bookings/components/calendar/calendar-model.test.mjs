// Run: node --experimental-strip-types --test <this file>
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysISO, eachDayISO, todayISO } from '../../../../lib/dates.ts';
import { buildCalendarModel } from './build-calendar-model.ts';

process.env.TZ = 'Asia/Kolkata';

const dates = ['2026-12-07', '2026-12-08', '2026-12-09'];
const roomTypes = [{ id: 'suite', rooms: [{ id: 'u401' }, { id: 'u402' }] }];
const booking = (id, roomId, checkIn, checkOut, roomTypeId = 'suite') => ({
  id,
  roomId,
  roomTypeId,
  checkIn,
  checkOut,
});

test('addDaysISO does not lose a day east of UTC', () => {
  assert.equal(addDaysISO('2026-12-07', 1), '2026-12-08');
  assert.equal(addDaysISO('2026-12-31', 1), '2027-01-01');
  assert.deepEqual(eachDayISO('2026-12-07', '2026-12-10'), dates);
});

test('todayISO is the local calendar day', () => {
  // 07 Dec 01:00 in India is still 06 Dec in UTC.
  assert.equal(todayISO(new Date('2026-12-06T19:30:00Z')), '2026-12-07');
});

test('check-out day is not an occupied night', () => {
  const model = buildCalendarModel(roomTypes, dates, [
    booking('a', 'u401', '2026-12-07', '2026-12-09'),
  ]);
  assert.equal(model.units.u401['2026-12-07'].nights, 2);
  assert.equal(model.units.u401['2026-12-08'].covered, true);
  assert.equal(model.units.u401['2026-12-09'], undefined);
});

test('a stay that began before the range is clipped to the first column', () => {
  const model = buildCalendarModel(roomTypes, dates, [
    booking('a', 'u401', '2026-12-01', '2026-12-08'),
  ]);
  assert.equal(model.units.u401['2026-12-07'].nights, 1);
});

test('bookings without a room go to the unassigned row, never onto a unit', () => {
  const model = buildCalendarModel(roomTypes, dates, [
    booking('a', '', '2026-12-07', '2026-12-08'),
    booking('b', 'unit-of-another-type', '2026-12-07', '2026-12-08'),
  ]);
  assert.deepEqual(model.units.u401, {});
  assert.deepEqual(model.units.u402, {});
  assert.equal(model.unassigned.suite.length, 2);
});

test('two bookings in one room on one night are both still visible', () => {
  const model = buildCalendarModel(roomTypes, dates, [
    booking('a', 'u401', '2026-12-07', '2026-12-09'),
    booking('b', 'u401', '2026-12-08', '2026-12-09'),
  ]);
  assert.equal(model.units.u401['2026-12-07'].booking.id, 'a');
  assert.equal(model.unassigned.suite[0]['2026-12-08'].booking.id, 'b');
});

test('a booking of an unknown room type adds nothing', () => {
  const model = buildCalendarModel(roomTypes, dates, [
    booking('a', 'u401', '2026-12-07', '2026-12-08', 'demo-type'),
  ]);
  assert.deepEqual(model.units.u401, {});
  assert.deepEqual(model.unassigned.suite, []);
});
