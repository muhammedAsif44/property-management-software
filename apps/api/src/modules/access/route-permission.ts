import type { CrudAction, ModuleKey } from './permission-modules';

const METHOD_ACTION: Record<string, CrudAction> = {
  GET: 'read',
  POST: 'create',
  PUT: 'update',
  PATCH: 'update',
  DELETE: 'delete',
};

type Rule = {
  path: RegExp;
  /** Limits the rule to these methods. */
  methods?: string[];
  module: ModuleKey | null;
  action?: CrudAction;
};

// First match wins, so the more specific rules come first.
const RULES: Rule[] = [
  { path: /^\/bookings\/occupancy/, module: 'room_calendar' },
  // Asking for a deletion is part of normal booking work; deciding on it is not.
  { path: /^\/bookings\/[^/]+\/request-deletion/, module: 'bookings', action: 'update' },
  { path: /deletion-requests\/pending/, module: 'approvals' },
  { path: /deletion-requests/, module: 'approvals', action: 'update' },
  { path: /(invoice|payments)/, module: 'invoices' },
  { path: /^\/bookings\/[^/]+\/(cancel|check-in|check-out|status)/, module: 'bookings', action: 'update' },
  { path: /^\/bookings/, module: 'bookings' },
  { path: /\/reports(\/|$)/, module: 'reports' },
  { path: /(agencies|settlements)/, module: 'agencies' },
  { path: /^\/guests/, module: 'guests' },
  // The room list is needed by the booking form, calendar and rooms page.
  { path: /^\/housekeeping\/units/, methods: ['GET'], module: null },
  { path: /^\/housekeeping\/units\/[^/]+\/status/, module: 'housekeeping' },
  { path: /^\/housekeeping\/units/, module: 'rooms' },
  { path: /^\/housekeeping/, module: 'housekeeping' },
  { path: /^\/ota/, module: 'channels' },
  { path: /^\/staff/, module: 'accounts' },
];

/** Which permission a request needs, or null when the route is not gated. */
export function permissionFor(method: string, url: string): [ModuleKey, CrudAction] | null {
  const path = url.split('?')[0].replace(/^\/api(\/v\d+)?/, '');
  const action = METHOD_ACTION[method];
  if (!action) return null;

  const rule = RULES.find((r) => r.path.test(path) && (!r.methods || r.methods.includes(method)));
  if (rule) return rule.module ? [rule.module, rule.action ?? action] : null;

  // Everyone needs to read their properties; only creating or changing one is gated.
  if (/^\/properties(\/[^/]+)?\/?$/.test(path) && action !== 'read') return ['properties', action];
  return null;
}
