'use client';

import React, { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, Lock, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Menu, MenuContent, MenuTrigger, Modal, buttonStyles, fieldStyles, menuItemStyles, panelStyles } from '@/components/ui/panel';
import { Skeleton } from '@/components/ui/skeleton';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useSettingsPane } from '@/components/settings/settings-shell';
import { usePermissions } from '@/lib/permissions/use-permissions';
import {
  ActionFlags,
  BuiltInRole,
  CRUD_ACTIONS,
  CrudAction,
  ModulePermissions,
  PermissionModule,
  ROLE_LABEL,
  RolesResponse,
  fullAccess,
  noAccess,
  readOnly,
  summarizeAccess,
  useRoleMutations,
  useRolesQuery,
} from './access.api';

interface RoleView {
  key: string;
  label: string;
  note: string;
  locked: boolean;
  customised: boolean;
  customId?: string;
  builtIn?: BuiltInRole;
  description?: string;
  userCount: number;
  permissions: ModulePermissions;
}

const PRESETS = [
  { label: 'No access', make: noAccess },
  { label: 'View only', make: readOnly },
  { label: 'Full access', make: fullAccess },
];

const BASE_ROLES = ['MANAGER', 'RECEPTION_STAFF', 'HOUSEKEEPING', 'VIEWER'] as const;
const LABEL = 'block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';

const accounts = (n: number) => `${n} ${n === 1 ? 'account' : 'accounts'}`;

function toViews(data: RolesResponse): RoleView[] {
  return [
    ...data.builtIn.map((r) => ({
      key: r.role,
      label: ROLE_LABEL[r.role],
      note: `${accounts(r.userCount)}${r.customised ? ', changed' : ''}`,
      locked: r.locked,
      customised: r.customised,
      builtIn: r.role,
      userCount: r.userCount,
      permissions: r.permissions,
    })),
    ...data.custom.map((r) => ({
      key: r.id,
      label: r.name,
      note: accounts(r.userCount),
      locked: false,
      customised: true,
      customId: r.id,
      description: r.description ?? '',
      userCount: r.userCount,
      permissions: r.permissions,
    })),
  ];
}

/** Four small bars, one per right. */
function AccessMeter({ flags }: { flags: ActionFlags }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-end gap-0.5">
      {CRUD_ACTIONS.map((action, i) => (
        <span
          key={action}
          className={`w-1.5 rounded-sm ${['h-2', 'h-2.5', 'h-3', 'h-3.5'][i]} ${
            flags[action] ? 'bg-emerald-700 dark:bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700'
          }`}
        />
      ))}
    </span>
  );
}

function PermissionDropdown({
  module,
  flags,
  disabled,
  onChange,
}: {
  module: PermissionModule;
  flags: ActionFlags;
  disabled: boolean;
  onChange: (flags: ActionFlags) => void;
}) {
  const toggle = (action: CrudAction, checked: boolean) => {
    if (action === 'read' && !checked) return onChange(noAccess());
    onChange({ ...flags, [action]: checked, ...(checked && { read: true }) });
  };

  return (
    <Menu modal={false}>
      <MenuTrigger
        disabled={disabled}
        aria-label={`${module.label} access: ${summarizeAccess(flags)}`}
        className={`${buttonStyles.outline} w-full !justify-between sm:w-56`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <AccessMeter flags={flags} />
          <span className="truncate">{summarizeAccess(flags)}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent className="w-64">
        <DropdownMenu.Label className="px-2.5 py-1 text-[11px] text-slate-400">Quick choice</DropdownMenu.Label>
        {PRESETS.map((preset) => (
          <DropdownMenu.Item
            key={preset.label}
            className={`${menuItemStyles} justify-between`}
            onSelect={(e) => {
              e.preventDefault();
              onChange(preset.make());
            }}
          >
            {preset.label}
            {summarizeAccess(preset.make()) === summarizeAccess(flags) && <Check className="h-4 w-4 text-emerald-700" aria-label="Current choice" />}
          </DropdownMenu.Item>
        ))}
        <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
        <DropdownMenu.Label className="px-2.5 py-1 text-[11px] text-slate-400">Or pick exactly</DropdownMenu.Label>
        {CRUD_ACTIONS.map((action) => (
          <DropdownMenu.CheckboxItem
            key={action}
            checked={flags[action]}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(c) => toggle(action, c === true)}
            className={`${menuItemStyles} justify-between capitalize`}
          >
            {action}
            <DropdownMenu.ItemIndicator>
              <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.CheckboxItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

export function RolePermissionsView() {
  const { data, isLoading, isError, refetch } = useRolesQuery();
  const mutations = useRoleMutations();
  const { can } = usePermissions();
  const editor = can('roles', 'update');

  const [selected, setSelected] = useState('MANAGER');
  const { scrollPaneTop } = useSettingsPane();
  const [mode, setMode] = useState<'edit' | 'compare'>('edit');
  const [draft, setDraft] = useState<ModulePermissions | null>(null);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseRole, setBaseRole] = useState<BuiltInRole>('RECEPTION_STAFF');

  useEffect(() => {
    if (!draft) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);

  if (isLoading) return <Skeleton className="h-96 w-full rounded-3xl" />;
  if (isError || !data) {
    return (
      <div role="alert" className={`p-8 text-center ${panelStyles}`}>
        <p className="mb-3 text-sm">Could not load roles.</p>
        <button type="button" className={buttonStyles.outline} onClick={() => refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const views = toViews(data);
  const role = views.find((v) => v.key === selected) ?? views[0];
  const values = draft ?? role.permissions;
  const locked = role.locked || !editor;
  const changed = data.modules.filter((m) => CRUD_ACTIONS.some((a) => values[m.key][a] !== role.permissions[m.key][a]));
  const visible = data.modules.filter((m) => `${m.label} ${m.description} ${m.area}`.toLowerCase().includes(search.trim().toLowerCase()));
  const areas = [...new Set(visible.map((m) => m.area))];

  const choose = (key: string) => {
    setSelected(key);
    setDraft(null);
    scrollPaneTop();
  };
  const change = (keys: string[], make: () => ActionFlags) =>
    setDraft({ ...values, ...Object.fromEntries(keys.map((k) => [k, make()])) });

  const save = () => {
    const done = { onSuccess: () => setDraft(null) };
    if (role.customId) mutations.update.mutate({ id: role.customId, permissions: values }, done);
    else mutations.saveBuiltIn.mutate({ role: role.builtIn!, permissions: values }, done);
  };

  const openDialog = (kind: 'add' | 'rename' | 'delete') => {
    setName(kind === 'rename' ? role.label : '');
    setDescription(kind === 'rename' ? role.description ?? '' : '');
    setDialog(kind);
  };

  const submitRole = (event: React.FormEvent) => {
    event.preventDefault();
    if (dialog === 'rename' && role.customId) {
      mutations.update.mutate({ id: role.customId, name, description }, { onSuccess: () => setDialog(null) });
      return;
    }
    mutations.create.mutate(
      { name, description, baseRole },
      {
        onSuccess: (raw: any) => {
          setDialog(null);
          choose((raw?.data ?? raw).id);
        },
      },
    );
  };

  const group = (title: string, items: RoleView[]) => (
    <div>
      <p className="px-2 pb-1 text-xs font-medium text-slate-400">{title}</p>
      {items.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">None yet. Use Add role.</p>}
      <ul className="space-y-0.5">
        {items.map((v) => (
          <li key={v.key}>
            <button
              type="button"
              aria-current={v.key === role.key ? 'true' : undefined}
              onClick={() => choose(v.key)}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                v.key === role.key
                  ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{v.label}</span>
                <span className="block truncate text-xs text-slate-500">{v.note}</span>
              </span>
              {v.locked && <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Locked" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-xs text-slate-500">
          Permissions can limit a role. They cannot give more than the server allows for the role it is based on.
        </p>
        <SegmentedTabs<'edit' | 'compare'>
          label="View"
          size="sm"
          options={[
            { value: 'edit', label: 'Edit a role' },
            { value: 'compare', label: 'Compare roles' },
          ]}
          value={mode}
          onChange={(next) => {
            setMode(next);
            scrollPaneTop();
          }}
        />
      </div>

      {mode === 'compare' ? (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-400">
              <tr>
                <th className="sticky left-0 bg-white dark:bg-slate-900 px-4 py-3 font-semibold">Area</th>
                {views.map((v) => (
                  <th key={v.key} className="whitespace-nowrap px-4 py-3 font-semibold">
                    {v.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.modules.map((m) => (
                <tr key={m.key}>
                  <th scope="row" className="sticky left-0 whitespace-nowrap bg-white dark:bg-slate-900 px-4 py-2.5 font-semibold">
                    {m.label}
                  </th>
                  {views.map((v) => (
                    <td key={v.key} className="whitespace-nowrap px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <AccessMeter flags={v.permissions[m.key]} />
                        {summarizeAccess(v.permissions[m.key])}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
          <nav aria-label="Roles" className={`space-y-3 p-3 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto ${panelStyles}`}>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold">Roles</h2>
              {can('roles', 'create') && (
                <button type="button" className={buttonStyles.primary} onClick={() => openDialog('add')}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add role
                </button>
              )}
            </div>
            {group('Built-in roles', views.filter((v) => v.builtIn))}
            {group('Your roles', views.filter((v) => v.customId))}
          </nav>

          <div className="min-w-0 space-y-5">
            <div className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${panelStyles}`}>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-slate-100">{role.label}.</span>{' '}
                {role.locked ? 'Always has full access.' : `${accounts(role.userCount)} with this role.`} Can see{' '}
                {data.modules.filter((m) => values[m.key].read).length} of {data.modules.length} areas.
              </p>
              {!locked && (
                <div className="flex flex-wrap items-center gap-2">
                  <Menu>
                    <MenuTrigger className={buttonStyles.outline}>
                      Start from a preset <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </MenuTrigger>
                    <MenuContent>
                      {PRESETS.map((p) => (
                        <DropdownMenu.Item key={p.label} className={menuItemStyles} onSelect={() => change(data.modules.map((m) => m.key), p.make)}>
                          {p.label} everywhere
                        </DropdownMenu.Item>
                      ))}
                    </MenuContent>
                  </Menu>
                  {role.customId ? (
                    <>
                      <button type="button" className={buttonStyles.ghost} onClick={() => openDialog('rename')}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Rename
                      </button>
                      <button type="button" className={`${buttonStyles.ghost} !text-rose-600`} onClick={() => openDialog('delete')}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                      </button>
                    </>
                  ) : (
                    role.customised && (
                      <button
                        type="button"
                        className={buttonStyles.ghost}
                        onClick={() => {
                          setDraft(null);
                          mutations.resetBuiltIn.mutate(role.builtIn!);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset to defaults
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <div className="relative max-w-sm">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find an area, for example invoices"
                aria-label="Find an area"
                className={`${fieldStyles} !pl-10`}
              />
            </div>

            {areas.length === 0 && <p className="text-sm text-slate-500">No area matches.</p>}
            {areas.map((area) => {
              const modules = visible.filter((m) => m.area === area);
              return (
                <section key={area} aria-label={area} className={`overflow-hidden ${panelStyles}`}>
                  <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
                    <h3 className="text-xs font-semibold text-slate-400">{area}</h3>
                    {!locked && (
                      <Menu>
                        <MenuTrigger className={buttonStyles.ghost}>
                          Set all in {area}
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent>
                          {PRESETS.map((p) => (
                            <DropdownMenu.Item key={p.label} className={menuItemStyles} onSelect={() => change(modules.map((m) => m.key), p.make)}>
                              {p.label}
                            </DropdownMenu.Item>
                          ))}
                        </MenuContent>
                      </Menu>
                    )}
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {modules.map((m) => (
                      <li key={m.key} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {m.label}
                            {changed.includes(m) && (
                              <span className="rounded-full bg-sky-100 dark:bg-sky-950 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                                Unsaved change
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">{m.description}</p>
                        </div>
                        <PermissionDropdown module={m} flags={values[m.key]} disabled={locked} onChange={(flags) => change([m.key], () => ({ ...flags }))} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}

            {changed.length > 0 && (
              <div
                role="region"
                aria-label="Unsaved changes"
                className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-lg"
              >
                <p className="text-sm">
                  <span className="font-bold">{changed.length} changed</span> for {role.label}. Nothing applies until you save.
                </p>
                <div className="flex gap-2">
                  <button type="button" className={buttonStyles.ghost} onClick={() => setDraft(null)}>
                    Discard
                  </button>
                  <button type="button" className={buttonStyles.primary} disabled={mutations.update.isPending || mutations.saveBuiltIn.isPending} onClick={save}>
                    Save changes
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={dialog === 'add' || dialog === 'rename'} onOpenChange={(o) => !o && setDialog(null)} title={dialog === 'rename' ? 'Rename role' : 'Add role'}>
        <form onSubmit={submitRole} className="space-y-4">
          <label className={LABEL}>
            Name
            <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Night auditor" className={fieldStyles} />
          </label>
          <label className={LABEL}>
            Description (optional)
            <input maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} className={fieldStyles} />
          </label>
          {dialog === 'add' && (
            <label className={LABEL}>
              Start from
              <select value={baseRole} onChange={(e) => setBaseRole(e.target.value as BuiltInRole)} className={fieldStyles}>
                {BASE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonStyles.ghost} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="submit" className={buttonStyles.primary} disabled={mutations.create.isPending || mutations.update.isPending}>
              {dialog === 'rename' ? 'Save' : 'Add role'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Delete ${role.label}?`}
        description={role.userCount > 0 ? `${accounts(role.userCount)} use this role. Give them another role in Accounts first.` : 'Nobody has this role. It is removed for good.'}
      >
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyles.ghost} onClick={() => setDialog(null)}>
            Cancel
          </button>
          <button
            type="button"
            className={buttonStyles.danger}
            disabled={role.userCount > 0}
            onClick={() =>
              mutations.remove.mutate(role.customId!, {
                onSuccess: () => {
                  setDialog(null);
                  choose('MANAGER');
                },
              })
            }
          >
            Delete role
          </button>
        </div>
      </Modal>
    </div>
  );
}
