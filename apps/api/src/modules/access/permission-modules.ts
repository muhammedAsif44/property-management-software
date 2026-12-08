import { UserRole } from '@prisma/client';

export const CRUD_ACTIONS = ['read', 'create', 'update', 'delete'] as const;
export type CrudAction = (typeof CRUD_ACTIONS)[number];
export type ActionFlags = Record<CrudAction, boolean>;

export const PERMISSION_MODULES = [
  { key: 'bookings', area: 'Front desk', label: 'Bookings', description: 'Reservations, check-in and check-out.' },
  { key: 'room_calendar', area: 'Front desk', label: 'Room calendar', description: 'Which rooms are free or taken.' },
  { key: 'approvals', area: 'Front desk', label: 'Approvals', description: 'Requests to delete a booking.' },
  { key: 'guests', area: 'Front desk', label: 'Guests', description: 'Guest records and history.' },
  { key: 'rooms', area: 'Rooms', label: 'Rooms and units', description: 'Room types, rooms and prices.' },
  { key: 'housekeeping', area: 'Rooms', label: 'Housekeeping', description: 'Cleaning status and tasks.' },
  { key: 'invoices', area: 'Business', label: 'Invoices and payments', description: 'Bills, payments and templates.' },
  { key: 'agencies', area: 'Business', label: 'Agencies', description: 'Travel agents, commission and settlements.' },
  { key: 'channels', area: 'Business', label: 'Channels', description: 'Booking.com, Expedia and other channels.' },
  { key: 'reports', area: 'Business', label: 'Reports', description: 'Revenue and occupancy reports.' },
  { key: 'properties', area: 'Administration', label: 'Properties', description: 'Hotels and resorts in your organization.' },
  { key: 'accounts', area: 'Administration', label: 'Accounts', description: 'Staff who can sign in.' },
  { key: 'roles', area: 'Administration', label: 'Roles and permissions', description: 'What each role may do.' },
  { key: 'activity', area: 'Administration', label: 'Activity log', description: 'History of changes.' },
] as const;

export type ModuleKey = (typeof PERMISSION_MODULES)[number]['key'];
export type ModulePermissions = Record<ModuleKey, ActionFlags>;

export const EDITABLE_ROLES: UserRole[] = [
  UserRole.MANAGER,
  UserRole.RECEPTION_STAFF,
  UserRole.HOUSEKEEPING,
  UserRole.VIEWER,
];

const FLAG: Record<string, CrudAction> = { r: 'read', c: 'create', u: 'update', d: 'delete' };

/** "rcu" means read, create and update. Modules left out get nothing. */
function build(spec: Partial<Record<ModuleKey, string>>): ModulePermissions {
  const result = {} as ModulePermissions;
  for (const { key } of PERMISSION_MODULES) {
    const flags: ActionFlags = { read: false, create: false, update: false, delete: false };
    for (const letter of spec[key] ?? '') flags[FLAG[letter]] = true;
    result[key] = flags;
  }
  return result;
}

const everything = build(
  Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, 'rcud'])) as Record<ModuleKey, string>,
);

/** Mirrors which menus each role had before permissions existed. */
export const DEFAULT_PERMISSIONS: Record<UserRole, ModulePermissions> = {
  SUPER_ADMIN: everything,
  OWNER: everything,
  MANAGER: build({
    bookings: 'rcud', room_calendar: 'rcud', approvals: 'rcud', guests: 'rcud', rooms: 'rcud',
    housekeeping: 'rcud', invoices: 'rcud', agencies: 'rcud', channels: 'rcud', reports: 'r',
    accounts: 'rcu', roles: 'r', activity: 'r',
  }),
  RECEPTION_STAFF: build({
    bookings: 'rcu', room_calendar: 'r', guests: 'rcu', rooms: 'rcu', housekeeping: 'rcu', invoices: 'rcu',
  }),
  HOUSEKEEPING: build({ rooms: 'r', housekeeping: 'ru' }),
  VIEWER: build({ bookings: 'r', room_calendar: 'r', guests: 'r', rooms: 'r', housekeeping: 'r', invoices: 'r' }),
};

/** Accepts untrusted JSON and returns a complete, safe permission map. */
export function normalizePermissions(input: unknown): ModulePermissions {
  const source = (input && typeof input === 'object' ? input : {}) as Record<string, Partial<ActionFlags>>;
  const result = {} as ModulePermissions;
  for (const { key } of PERMISSION_MODULES) {
    const given = source[key] ?? {};
    const create = given.create === true;
    const update = given.update === true;
    const remove = given.delete === true;
    // Create, update and delete always include read.
    result[key] = { read: given.read === true || create || update || remove, create, update, delete: remove };
  }
  return result;
}
