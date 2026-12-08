// Run: node --experimental-strip-types --test <this file>
import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionFor } from './route-permission.ts';

const check = (method, url, expected) => assert.deepEqual(permissionFor(method, url), expected, `${method} ${url}`);

test('maps real API routes to permissions', () => {
  check('GET', '/api/v1/bookings/occupancy?propertyId=1', ['room_calendar', 'read']);
  check('POST', '/api/v1/bookings', ['bookings', 'create']);
  check('POST', '/api/v1/bookings/9/check-in', ['bookings', 'update']);
  check('POST', '/api/v1/bookings/9/request-deletion', ['bookings', 'update']);
  check('POST', '/api/v1/bookings/deletion-requests/9/approve', ['approvals', 'update']);
  check('POST', '/api/v1/bookings/9/invoice', ['invoices', 'create']);
  check('POST', '/api/v1/bookings/9/payments', ['invoices', 'create']);
  check('GET', '/api/v1/properties/9/agencies', ['agencies', 'read']);
  check('GET', '/api/v1/properties/9/reports/revenue', ['reports', 'read']);
  check('PATCH', '/api/v1/housekeeping/units/9/status', ['housekeeping', 'update']);
  check('DELETE', '/api/v1/housekeeping/units/9', ['rooms', 'delete']);
  check('GET', '/api/ota/channels', ['channels', 'read']);
  check('PATCH', '/api/v1/staff/9/role', ['accounts', 'update']);
  check('POST', '/api/v1/properties', ['properties', 'create']);
});

test('leaves shared reads and sign-in routes open', () => {
  check('GET', '/api/v1/properties', null);
  check('GET', '/api/v1/housekeeping/units', null);
  check('PATCH', '/api/v1/properties/switch/9', null);
  check('POST', '/api/v1/auth/logout', null);
  check('GET', '/api/v1/access/me', null);
});
