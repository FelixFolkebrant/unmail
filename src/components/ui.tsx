import { Check, ChevronDown, Filter, Inbox, LoaderCircle, X } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Case } from '../../shared/types';
import type { Sort } from '../lib/format';

export function Button({
  variant = 'secondary',
  className = '',
  children,
  busy,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={`button ${variant} ${className}`}
    >
      {busy && <LoaderCircle size={16} className="spin" />}
      {children}
    </button>
  );
}
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" {...props} className={`icon-button ${className}`} aria-label={label} title={label}>
      {children}
    </button>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={30} strokeWidth={1.5} />
      <p>{title}</p>
      {children}
    </div>
  );
}
export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          key={tab.id}
          className={value === tab.id ? 'active' : ''}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count !== undefined && <span>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const focused = document.activeElement as HTMLElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      focused?.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={`modal ${className}`}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-title">
        <h2>{title}</h2>
        <IconButton label="Close dialog" onClick={onClose}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
export function Popover({
  trigger,
  children,
  className = '',
}: {
  trigger: (toggle: () => void, open: boolean) => ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className={`popover-wrap ${className}`} ref={ref}>
      {trigger(() => setOpen((v) => !v), open)}
      {open && (
        <div
          className="popover"
          onClick={(e) => {
            if ((e.target as Element).closest('[data-close]')) setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
export function CheckBox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <label className={`checkbox ${checked ? 'checked' : ''}`}>
      <input type="checkbox" className="sr-only" checked={checked} aria-label={label} onChange={onChange} />
      {checked && <Check size={15} />}
    </label>
  );
}
export interface Filters {
  query: string;
  source: string;
  snoozed: boolean;
}
export const emptyFilters: Filters = { query: '', source: '', snoozed: false };
export function filterItems(items: Case[], filters: Filters) {
  return items.filter(
    (i) =>
      `${i.title} ${i.who} ${i.summary} ${i.context}`.toLowerCase().includes(filters.query.toLowerCase()) &&
      (!filters.source || i.source === filters.source),
  );
}
export function ViewHeader({
  title,
  count,
  children,
  sort,
  onSort,
  filters,
  onFilter,
  items = [],
  allowSnoozed = false,
}: {
  title: string;
  count?: string;
  children?: ReactNode;
  sort?: Sort;
  onSort?: (s: Sort) => void;
  filters?: Filters;
  onFilter?: (filters: Filters) => void;
  items?: Case[];
  allowSnoozed?: boolean;
}) {
  const activeFilters = filters && (filters.query || filters.source || filters.snoozed);
  return (
    <header className={`view-header panel ${count ? 'with-count' : ''}`}>
      <div className="header-top">
        <div>
          <h1>{title}</h1>
          {count && <p className="header-count">{count}</p>}
        </div>
        <div className="header-tools">
          {onSort && (
            <label className="sort-select">
              <span className="sr-only">Sort items</span>
              <select aria-label="Sort items" value={sort} onChange={(e) => onSort(e.target.value as Sort)}>
                <option value="priority">Sort by priority</option>
                <option value="latest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Sort by name</option>
              </select>
              <ChevronDown size={14} />
            </label>
          )}
          {filters && onFilter && (
            <Popover
              trigger={(toggle, open) => (
                <IconButton
                  label="Filter items"
                  aria-expanded={open}
                  onClick={toggle}
                  className={activeFilters ? 'filter-active' : ''}
                >
                  <Filter size={20} />
                </IconButton>
              )}
            >
              <div className="filter-form">
                <label>
                  Search
                  <input
                    value={filters.query}
                    onChange={(e) => onFilter({ ...filters, query: e.target.value })}
                    placeholder="Filter items…"
                  />
                </label>
                <label>
                  Source
                  <select
                    value={filters.source}
                    onChange={(e) => onFilter({ ...filters, source: e.target.value })}
                  >
                    <option value="">All sources</option>
                    {[...new Set(items.map((i) => i.source))].filter(Boolean).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {allowSnoozed && (
                  <label className="inline-label">
                    <input
                      type="checkbox"
                      checked={filters.snoozed}
                      onChange={(e) => onFilter({ ...filters, snoozed: e.target.checked })}
                    />
                    Show snoozed
                  </label>
                )}
                {activeFilters && (
                  <Button variant="ghost" onClick={() => onFilter(emptyFilters)}>
                    Clear filters
                  </Button>
                )}
              </div>
            </Popover>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}
