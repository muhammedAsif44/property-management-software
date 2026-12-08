'use client';

import React, { useMemo, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Check,
  ChevronDown,
  Mail,
  MoreHorizontal,
  Plus,
  Power,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SettingsShell } from '@/components/settings/settings-shell';
import {
  Menu,
  MenuContent,
  MenuTrigger,
  Modal,
  buttonStyles,
  fieldStyles,
  menuItemStyles,
  panelStyles,
} from '@/components/ui/panel';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { BuiltInRole, ROLE_LABEL, useRolesQuery } from '@/features/access/access.api';
import { authService } from '@/features/auth';
import { usePropertyStore, useActivePropertyQuery } from '@/features/properties';
import {
  StaffItem,
  StaffRole,
  useDeleteStaffMutation,
  useInviteStaffMutation,
  useReactivateStaffMutation,
  useStaffDirectoryQuery,
  useSuspendStaffMutation,
} from '@/features/staff';
import { httpClient } from '@/lib/api/http-client';
import { usePermissions } from '@/lib/permissions/use-permissions';

const STAFF_ROLES: StaffRole[] = ['MANAGER', 'RECEPTION_STAFF', 'HOUSEKEEPING', 'VIEWER'];

const STATUS = {
  ACTIVE: {
    label: 'Active',
    tone: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  INVITED: {
    label: 'Invited',
    tone: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  REMOVED: {
    label: 'Suspended',
    tone: 'bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  },
};

interface RoleOption {
  value: string;
  label: string;
  role: StaffRole;
  customRoleId?: string;
}

type Member = StaffItem & {
  user: StaffItem['user'] & { customRole?: { id: string; name: string } | null };
};

const valueOf = (member: Member) => member.user.customRole?.id ?? member.role;

export default function AccountsPage() {
  const toast = useToast();
  const client = useQueryClient();
  const { can } = usePermissions();
  useActivePropertyQuery();
  const property = usePropertyStore((s) => s.activeProperty);

  const staff = useStaffDirectoryQuery(property?.id);
  const roles = useRolesQuery(can('roles'));
  const profile = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authService.getProfile(),
    staleTime: 600000,
  });
  const myRole = profile.data?.user?.role || profile.data?.data?.user?.role;
  const isOwner = myRole === 'OWNER' || myRole === 'SUPER_ADMIN';

  const invite = useInviteStaffMutation(property?.id);
  const suspend = useSuspendStaffMutation();
  const reactivate = useReactivateStaffMutation();
  const remove = useDeleteStaffMutation();
  const setRole = useMutation({
    mutationFn: ({ staffId, option }: { staffId: string; option: RoleOption }) =>
      httpClient.patch(`/staff/${staffId}/role`, {
        role: option.role,
        customRoleId: option.customRoleId,
      }),
    onSuccess: () => {
      toast.success('Role updated');
      client.invalidateQueries({ queryKey: ['staff'] });
      client.invalidateQueries({ queryKey: ['access'] });
    },
    onError: (error: any) => toast.error(error?.message || 'Could not change the role.'),
  });

  const options: RoleOption[] = useMemo(
    () => [
      ...STAFF_ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role as BuiltInRole], role })),
      ...(roles.data?.custom ?? []).map((c) => ({
        value: c.id,
        label: c.name,
        role: c.baseRole as StaffRole,
        customRoleId: c.id,
      })),
    ],
    [roles.data],
  );

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [newRole, setNewRole] = useState<string>('RECEPTION_STAFF');
  const [deleting, setDeleting] = useState<Member | null>(null);

  const members = ((staff.data?.staff ?? []) as Member[]).filter(
    (m) =>
      `${m.user.fullName ?? ""} ${m.user.email}`.toLowerCase().includes(search.trim().toLowerCase()) &&
      (!roleFilter || valueOf(m) === roleFilter) &&
      (!statusFilter || m.status === statusFilter),
  );

  const submitInvite = (event: React.FormEvent) => {
    event.preventDefault();
    const option = options.find((o) => o.value === newRole)!;
    invite.mutate(
      { email: email.trim(), role: option.role, propertyId: property?.id, fullName: inviteName.trim() || undefined },
      {
        onSuccess: (data) => {
          if (option.customRoleId && data.staff?.id)
            setRole.mutate({ staffId: data.staff.id, option });
          setAdding(false);
          setEmail('');
          setInviteName('');
        },
      },
    );
  };

  const selectClass = `${fieldStyles} !w-auto`;

  return (
    <SettingsShell
      title="Accounts"
      description={`Staff who can sign in to ${property?.name ?? 'this property'}.`}
      module="accounts"
      actions={
        can('accounts', 'create') && (
          <button type="button" className={buttonStyles.primary} onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add account
          </button>
        )
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email"
              aria-label="Search by email"
              className={`${fieldStyles} !pl-10`}
            />
          </div>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All roles</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All statuses</option>
            {Object.entries(STATUS).map(([value, s]) => (
              <option key={value} value={value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {staff.isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : staff.isError ? (
        <div role="alert" className={`p-8 text-center ${panelStyles}`}>
          <p className="mb-3 text-sm">
            {(staff.error as any)?.message || 'Could not load accounts.'}
          </p>
          <button type="button" className={buttonStyles.outline} onClick={() => staff.refetch()}>
            Try again
          </button>
        </div>
      ) : members.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No accounts found"
          description="Add an account, or clear the search and filters."
        />
      ) : (
        <div className={`overflow-x-auto ${panelStyles}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Account</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Last sign-in</th>
                <th className="px-5 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {members.map((member) => {
                const label =
                  options.find((o) => o.value === valueOf(member))?.label ??
                  member.user.customRole?.name ??
                  member.role;
                return (
                  <tr key={member.id}>
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          {(member.user.fullName || member.user.email).charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-900 dark:text-slate-100">
                            {member.user.fullName || member.user.email}
                          </span>
                          {member.user.fullName ? (
                            <span className="block truncate text-xs text-slate-500">{member.user.email}</span>
                          ) : (
                            member.status === 'INVITED' && <span className="block text-xs text-slate-500">Name is set when they sign up</span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <Menu>
                        <MenuTrigger
                          disabled={
                            !can('accounts', 'update') ||
                            member.status === 'REMOVED' ||
                            setRole.isPending
                          }
                          aria-label={`Role for ${member.user.email}: ${label}. Change role`}
                          className={buttonStyles.outline}
                        >
                          {label}
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent align="start">
                          <DropdownMenu.RadioGroup
                            value={valueOf(member)}
                            onValueChange={(value) =>
                              setRole.mutate({
                                staffId: member.id,
                                option: options.find((o) => o.value === value)!,
                              })
                            }
                          >
                            {options.map((o) => (
                              <DropdownMenu.RadioItem
                                key={o.value}
                                value={o.value}
                                className={`${menuItemStyles} justify-between`}
                              >
                                {o.label}
                                <DropdownMenu.ItemIndicator>
                                  <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                                </DropdownMenu.ItemIndicator>
                              </DropdownMenu.RadioItem>
                            ))}
                          </DropdownMenu.RadioGroup>
                        </MenuContent>
                      </Menu>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[member.status].tone}`}
                      >
                        {STATUS[member.status].label}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                      {member.user.lastLoginAt
                        ? new Date(member.user.lastLoginAt).toLocaleDateString('en-IN', {
                            dateStyle: 'medium',
                          })
                        : 'Never'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Menu>
                        <MenuTrigger
                          aria-label={`Actions for ${member.user.email}`}
                          className={`${buttonStyles.ghost} w-9 !px-0`}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent>
                          {member.status === 'INVITED' && (
                            <DropdownMenu.Item
                              className={menuItemStyles}
                              onSelect={() =>
                                invite.mutate({
                                  email: member.user.email,
                                  role: member.role,
                                  propertyId: property?.id,
                                })
                              }
                            >
                              <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Resend invite
                            </DropdownMenu.Item>
                          )}
                          <DropdownMenu.Item
                            className={menuItemStyles}
                            onSelect={() =>
                              (member.status === 'REMOVED' ? reactivate : suspend).mutate(member.id)
                            }
                          >
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />{' '}
                            {member.status === 'REMOVED' ? 'Activate login' : 'Suspend login'}
                          </DropdownMenu.Item>
                          {isOwner && (
                            <>
                              <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
                              <DropdownMenu.Item
                                className={`${menuItemStyles} !text-rose-600`}
                                onSelect={() => setDeleting(member)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove account
                              </DropdownMenu.Item>
                            </>
                          )}
                        </MenuContent>
                      </Menu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={adding}
        onOpenChange={setAdding}
        title="Add account"
        description="They sign up with this email to set their password."
      >
        <form onSubmit={submitInvite} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Name (optional)
            <input
              maxLength={80}
              autoComplete="off"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="If you leave this empty, they add it themselves"
              className={fieldStyles}
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Email
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldStyles}
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Role
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className={fieldStyles}
            >
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={buttonStyles.ghost} onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" className={buttonStyles.primary} disabled={invite.isPending}>
              {invite.isPending ? 'Adding' : 'Add account'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Remove account?"
        description={`${deleting?.user.email ?? ''} will lose access to this property. This cannot be undone.`}
      >
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyles.ghost} onClick={() => setDeleting(null)}>
            Cancel
          </button>
          <button
            type="button"
            className={buttonStyles.danger}
            onClick={() => {
              remove.mutate(deleting!.id);
              setDeleting(null);
            }}
          >
            Remove account
          </button>
        </div>
      </Modal>
    </SettingsShell>
  );
}
