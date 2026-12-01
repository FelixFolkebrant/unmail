import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { Check, Inbox, LoaderCircle, X } from 'lucide-react';
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { Case } from '../../shared/types';
import { cn } from '../lib/classes';
import type { Sort } from '../lib/format';
import { usePresence } from '../lib/usePresence';

const textLinkStyles =
  'button-link inline-flex min-h-[24px] items-center gap-[6px] bg-transparent p-0 text-[12px] font-medium text-ink [&:hover]:underline [&:hover]:underline-offset-[4px]';

const buttonStyles = cva(
  'button inline-flex min-h-[36px] items-center justify-start gap-[8px] rounded-control px-[13px] py-[9px] text-control leading-control font-medium whitespace-nowrap [transition:background_150ms] motion-reduce:[transition:none]',
  {
    variants: {
      variant: {
        primary: 'bg-ink text-paper [&:hover:not(:disabled)]:bg-ink-hover',
        secondary: 'bg-soft text-ink [&:hover:not(:disabled)]:bg-line',
        ghost: 'bg-transparent text-ink [&:hover:not(:disabled)]:bg-soft',
        link: [textLinkStyles, '[&:hover:not(:disabled)]:bg-soft'],
      },
    },
    defaultVariants: { variant: 'secondary' },
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonStyles>['variant']>;

export function Button({
  variant,
  className,
  children,
  busy,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={cn(buttonStyles({ variant }), className)}
    >
      {busy && <LoaderCircle size={16} className="motion-safe:animate-spin" />}
      {children}
    </button>
  );
}
export function ButtonLink({
  variant,
  className,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; variant?: ButtonVariant }) {
  return (
    <a
      {...props}
      className={cn(variant === 'link' ? textLinkStyles : buttonStyles({ variant }), className)}
    />
  );
}

export function IconButton({
  label,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'icon-button inline-flex min-h-[32px] w-[32px] shrink-0 items-center justify-center rounded-control p-[4px] text-muted [&:hover]:bg-soft [&:hover]:text-ink',
        className,
      )}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-[16px] px-[20px] py-[70px] text-center text-slate">
      <Inbox size={30} strokeWidth={1.5} />
      <p className="text-[14px] text-muted">{title}</p>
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
  const ref = useRef<HTMLDivElement>(null);
  const previousValue = useRef(value);
  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    animate: boolean;
  }>();

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const buttons = list.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const active = buttons[tabs.findIndex((tab) => tab.id === value)];
    const update = (animate = false) => {
      if (!active) {
        setIndicator(undefined);
        return;
      }
      const bounds = list.getBoundingClientRect();
      const button = active.getBoundingClientRect();
      const left = button.left - bounds.left;
      const top = button.bottom - bounds.top - 2;
      const width = button.width;
      setIndicator((current) => {
        if (current?.left === left && current.top === top && current.width === width) return current;
        return { left, top, width, animate: Boolean(animate && current && current.top === top) };
      });
    };
    update(previousValue.current !== value);
    previousValue.current = value;
    const observer = new ResizeObserver(() => update());
    observer.observe(list);
    for (const button of buttons) observer.observe(button);
    return () => observer.disconnect();
  }, [value, tabs]);

  return (
    <div className="tabs" role="tablist" ref={ref} data-indicator={indicator ? 'true' : undefined}>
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
      {indicator && (
        <span
          className="tab-indicator"
          aria-hidden="true"
          data-animate={indicator.animate}
          style={{ translate: `${indicator.left}px ${indicator.top}px`, width: indicator.width }}
        />
      )}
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
  const titleId = useId();
  const [open, setOpen] = useState(true);
  const present = usePresence(open, 90);
  const close = () => {
    ref.current?.close();
    setOpen(false);
  };
  useEffect(() => {
    const dialog = ref.current;
    const focused = document.activeElement as HTMLElement;
    dialog?.showModal();
    return () => {
      if (dialog?.open) {
        dialog.close();
        focused?.focus({ preventScroll: true });
      }
    };
  }, []);
  useEffect(() => {
    if (!present) onClose();
  }, [present, onClose]);
  return createPortal(
    <dialog
      ref={ref}
      className={clsx('modal', className)}
      aria-labelledby={titleId}
      inert={!open}
      aria-hidden={!open || undefined}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-title">
        <h2 id={titleId}>{title}</h2>
        <IconButton label="Close dialog" onClick={close}>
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
  const present = usePresence(open, 70);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        ref.current?.querySelector('button')?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className={clsx('popover-wrap', className)} ref={ref}>
      {trigger(() => setOpen((v) => !v), open)}
      {present && (
        <div
          className="popover"
          data-open={open}
          inert={!open}
          aria-hidden={!open || undefined}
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
  className,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
  className?: string;
}) {
  return (
    <label
      className={cn(
        'checkbox grid size-[18px] shrink-0 place-items-center rounded-[4px] border p-0 [&:hover]:border-ink',
        checked ? 'border-ink bg-ink text-paper' : 'border-slate text-ink',
        className,
      )}
    >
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
interface ViewToolsProps {
  sort?: Sort;
  onSort?: (s: Sort) => void;
  filters?: Filters;
  onFilter?: (filters: Filters) => void;
  items?: Case[];
  allowSnoozed?: boolean;
}

export function ViewTools({ sort, onSort, filters, onFilter, items = [], allowSnoozed }: ViewToolsProps) {
  const activeFilters = filters && (filters.query || filters.source || filters.snoozed);
  return (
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
        </label>
      )}
      {filters && onFilter && (
        <Popover
          trigger={(toggle, open) => (
            <IconButton
              label="Filter items"
              aria-expanded={open}
              onClick={toggle}
              className={clsx(activeFilters && 'filter-active bg-selected text-ink [&:hover]:bg-selected')}
            >
              <span className="interface-icon icon-filter" aria-hidden="true" />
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
  );
}

export function ViewHeader({
  title,
  count,
  children,
  ...tools
}: ViewToolsProps & {
  title: string;
  count?: string;
  children?: ReactNode;
}) {
  return (
    <header className={clsx('view-header painted', count && 'with-count')}>
      <div className="header-top">
        <div>
          <h1>{title}</h1>
          {count && <p className="header-count">{count}</p>}
        </div>
        <ViewTools {...tools} />
      </div>
      {children}
    </header>
  );
}
