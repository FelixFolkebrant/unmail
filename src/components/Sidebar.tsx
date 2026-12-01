import { clsx } from 'clsx';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import type { Page } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { useStore } from '../lib/store';
import { SidebarProjects } from './SidebarProjects';
import { IconButton } from './ui';

const navItem =
  'sidebar-item flex min-h-[34px] min-w-0 items-center gap-row rounded-control px-[9px] text-left text-[12.5px] text-secondary hover:bg-soft mobile:min-h-[40px]';
const sidebarPreference = 'unmail-sidebar-collapsed';

export function Sidebar({ onAccount, onSearch }: { onAccount: () => void; onSearch: () => void }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(sidebarPreference) === 'true');
  const { data, page, navigate } = useStore();
  const account = data?.account;
  const cases = data?.cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain') || [];
  const links: { page: Page; label: string; count?: number }[] = [
    { page: 'overview', label: 'Overview' },
    {
      page: 'conversations',
      label: 'Conversations',
      count: cases.filter((c) => c.category === 'conversations').length,
    },
    { page: 'tasks', label: 'Tasks', count: cases.filter((c) => c.category === 'tasks').length },
    { page: 'tracking', label: 'Tracking', count: cases.filter((c) => c.category === 'tracking').length },
    {
      page: 'updates',
      label: 'Updates',
      count: cases.filter((c) => c.category === 'updates' && c.status === 'unseen').length,
    },
  ];
  return (
    <aside
      className="sidebar z-20 flex min-h-0 flex-col px-[var(--sidebar-gutter)] pt-[14px] pb-[24px] mobile:px-[5px] short:overflow-y-auto short:py-row"
      data-collapsed={collapsed}
    >
      <div className="sidebar-brand flex shrink-0 items-center justify-between gap-1">
        <button
          type="button"
          className="sidebar-wordmark flex min-w-0 items-center gap-[8px] rounded-control py-0 pr-0 pl-[4px] text-brand"
          aria-label="Pantheon overview"
          title="Pantheon"
          onClick={() => navigate('overview')}
        >
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name sidebar-label">Pantheon</span>
        </button>
        <IconButton
          className="min-h-[28px] w-[26px] compact:hidden"
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls="sidebar-navigation"
          onClick={() => {
            localStorage.setItem(sidebarPreference, String(!collapsed));
            setCollapsed(!collapsed);
          }}
        >
          {collapsed ? (
            <PanelLeftOpen size={16} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} aria-hidden="true" />
          )}
        </IconButton>
      </div>
      <button
        type="button"
        className={clsx(navItem, 'mt-[25px] shrink-0 text-muted short:mt-[10px]')}
        aria-label="Search"
        title="Search"
        onClick={onSearch}
      >
        <span className="interface-icon icon-search" aria-hidden="true" />
        <span className="sidebar-label">Search</span>
      </button>
      <nav
        id="sidebar-navigation"
        className="mt-[18px] flex min-h-0 flex-col gap-[3px] overflow-y-auto short:mt-[10px]"
        aria-label="Main navigation"
      >
        {links.map((link) => (
          <button
            type="button"
            key={link.page}
            className={clsx(navItem, 'shrink-0')}
            title={link.label}
            aria-label={`${link.label}${link.count ? ` (${link.count})` : ''}`}
            aria-current={page === link.page ? 'page' : undefined}
            onClick={() => navigate(link.page)}
          >
            <span
              className="interface-icon"
              style={{ maskImage: `url(/icons/pantheon/${link.page}.svg)` }}
              aria-hidden="true"
            />
            <span className="sidebar-label">{link.label}</span>
            {Boolean(link.count) && (
              <span className="sidebar-label ml-auto text-[11.5px] text-muted tabular-nums">
                {link.count}
              </span>
            )}
          </button>
        ))}
        <SidebarProjects sidebarCollapsed={collapsed} />
      </nav>
      <div className="mt-auto flex shrink-0 flex-col gap-[10px] pt-[16px] short:gap-[5px]">
        <div className="mx-[6px] border-t border-line" />
        <div className="sidebar-settings flex gap-[3px]">
          <button
            type="button"
            className={clsx(navItem, 'flex-1 text-muted')}
            title="Settings"
            aria-label="Settings"
            aria-current={page === 'settings' ? 'page' : undefined}
            onClick={() => navigate('settings')}
          >
            <span className="interface-icon icon-settings" aria-hidden="true" />
            <span className="sidebar-label">Settings</span>
          </button>
          <button
            type="button"
            className={clsx(navItem, 'justify-center text-muted')}
            title="All mail"
            aria-label="All mail"
            aria-current={page === 'mail' ? 'page' : undefined}
            onClick={() => navigate('mail')}
          >
            <span className="interface-icon icon-archive" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className={navItem}
          title={account?.email || 'Account'}
          aria-label="Manage accounts"
          onClick={onAccount}
        >
          <span className="account-avatar">{account?.name.charAt(0).toUpperCase() || 'F'}</span>
          <span className="sidebar-label truncate">
            {account?.demo ? 'Personal account' : account?.name || 'Account'}
          </span>
        </button>
      </div>
    </aside>
  );
}
