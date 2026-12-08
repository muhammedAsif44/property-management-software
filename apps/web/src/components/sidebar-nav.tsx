'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, LucideIcon } from 'lucide-react';
import { Menu, MenuContent, MenuTrigger, menuItemStyles } from '@/components/ui/panel';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

export interface NavLeaf {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavSection {
  label: string;
  icon: LucideIcon;
  /** A section without children is a single page. */
  href?: string;
  children?: NavLeaf[];
}

export interface NavGroup {
  label: string;
  sections: NavSection[];
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';
const ROW = 36;

const headClass = (current: boolean) =>
  `flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-full px-3 text-left text-[13px] font-medium transition-colors ${FOCUS} ${
    current
      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]'
      : 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
  }`;

/** The curved lines joining a section to its pages. The active page's line is drawn in the brand colour. */
function Branches({ count, active }: { count: number; active: number }) {
  const y = (i: number) => i * ROW + ROW / 2;
  const elbow = (i: number) => `M 22 ${y(i) - 10} Q 22 ${y(i)} 32 ${y(i)}`;
  return (
    <svg aria-hidden="true" width={36} height={count * ROW} className="pointer-events-none absolute left-0 top-0 fill-none">
      <path d={`M 22 0 V ${y(count - 1) - 10}`} className="stroke-slate-300 dark:stroke-slate-700" strokeWidth={1.5} />
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={elbow(i)} className="stroke-slate-300 dark:stroke-slate-700" strokeWidth={1.5} />
      ))}
      {active >= 0 && <path d={`M 22 0 V ${y(active) - 10} Q 22 ${y(active)} 32 ${y(active)}`} className="stroke-emerald-700 dark:stroke-emerald-400" strokeWidth={1.5} />}
    </svg>
  );
}

export function SidebarNav({
  groups,
  activeHref,
  collapsed,
  onNavigate,
}: {
  groups: NavGroup[];
  activeHref?: string;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const holding = groups
    .flatMap((g) => g.sections)
    .find((s) => s.children?.some((c) => c.href === activeHref))?.label;
  // One section open at a time; it follows the current page.
  const [open, setOpen] = useState<string | undefined>(holding);
  useEffect(() => {
    if (holding) setOpen(holding);
  }, [holding]);

  return (
    <nav aria-label="Main">
      {groups.map((group) => (
        <div key={group.label}>
          {collapsed ? (
            <div className="mx-2 my-2 border-t border-slate-200 dark:border-slate-800" />
          ) : (
            <p className="px-3 pb-1.5 pt-4 text-[11px] font-medium text-slate-400">{group.label}</p>
          )}
          <ul className="space-y-0.5">
            {group.sections.map((section) => {
              const Icon = section.icon;
              const current = section.href ? section.href === activeHref : section.label === holding;

              if (section.href) {
                return (
                  <li key={section.label}>
                    <Link
                      href={section.href}
                      onClick={onNavigate}
                      aria-current={current ? 'page' : undefined}
                      aria-label={collapsed ? section.label : undefined}
                      title={collapsed ? section.label : undefined}
                      className={`${headClass(current)} ${collapsed ? 'justify-center' : ''}`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{section.label}</span>}
                    </Link>
                  </li>
                );
              }

              const children = section.children ?? [];

              if (collapsed) {
                return (
                  <li key={section.label}>
                    <Menu>
                      <MenuTrigger aria-label={section.label} title={section.label} className={`${headClass(current)} justify-center`}>
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </MenuTrigger>
                      <MenuContent align="start">
                        <DropdownMenu.Label className="px-2.5 py-1 text-[11px] text-slate-400">{section.label}</DropdownMenu.Label>
                        {children.map((child) => (
                          <DropdownMenu.Item key={child.href} asChild>
                            <Link href={child.href} onClick={onNavigate} className={menuItemStyles}>
                              <child.icon className="h-3.5 w-3.5" aria-hidden="true" />
                              {child.label}
                            </Link>
                          </DropdownMenu.Item>
                        ))}
                      </MenuContent>
                    </Menu>
                  </li>
                );
              }

              const isOpen = open === section.label;
              return (
                <li key={section.label}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? undefined : section.label)}
                    className={headClass(current)}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{section.label}</span>
                    <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 opacity-60 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <div className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                    <div className={`min-h-0 overflow-hidden ${isOpen ? '' : 'invisible'}`}>
                      <ul className="relative my-1">
                        <Branches count={children.length} active={children.findIndex((c) => c.href === activeHref)} />
                        {children.map((child) => {
                          const active = child.href === activeHref;
                          return (
                            <li key={child.href} className="flex h-9 items-center pl-9">
                              <Link
                                href={child.href}
                                onClick={onNavigate}
                                aria-current={active ? 'page' : undefined}
                                className={`flex h-8 w-full items-center gap-2 rounded-full px-3 text-[13px] ${FOCUS} ${
                                  active
                                    ? 'bg-emerald-800 font-semibold text-white'
                                    : 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                <child.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{child.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
