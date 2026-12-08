'use client';

import React, { useRef } from 'react';

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ElementType;
  /** Small count shown after the label. */
  count?: number;
}

interface SegmentedTabsProps<T extends string> {
  options: SegmentedTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group, e.g. "Property sections". */
  label: string;
  /**
   * tabs: switches which panel is shown (role="tablist", arrow keys move between tabs).
   * toggle: picks a setting value (buttons with aria-pressed).
   */
  variant?: 'tabs' | 'toggle';
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * The one segmented control for Settings: a pill track with the active segment raised.
 * Scrolls sideways on narrow screens instead of wrapping.
 */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  variant = 'tabs',
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const isTabs = variant === 'tabs';

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (!isTabs) return;
    const last = options.length - 1;
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  const height = size === 'sm' ? 'h-8 px-3' : 'h-9 px-3.5';

  return (
    <div
      role={isTabs ? 'tablist' : 'group'}
      aria-label={label}
      className={`inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-slate-200/70 p-0.5 scrollbar-none dark:bg-slate-800 ${className}`}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role={isTabs ? 'tab' : undefined}
            aria-selected={isTabs ? active : undefined}
            aria-pressed={isTabs ? undefined : active}
            tabIndex={isTabs && !active ? -1 : 0}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${height} ${
              active
                ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.12)] dark:bg-slate-950 dark:text-white'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            {option.label}
            {option.count !== undefined && (
              <span className={`tabular-nums ${active ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-400'}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
