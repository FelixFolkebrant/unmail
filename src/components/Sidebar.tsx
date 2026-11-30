import type { Page } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { useStore } from '../lib/store';

export function Sidebar({ onSearch, onAccount }: { onSearch: () => void; onAccount: () => void }) {
  const { data, page, navigate } = useStore();
  const cases = data?.cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain') || [];
  const links: { page: Page; label: string; count: number }[] = [
    {
      page: 'overview',
      label: 'Overview',
      count: cases.filter((c) => c.category !== 'unimportant' && c.status !== 'seen').length,
    },
    {
      page: 'updates',
      label: 'Updates',
      count: cases.filter((c) => c.category === 'updates' && c.status === 'unseen').length,
    },
    {
      page: 'tasks',
      label: 'Tasks',
      count: cases.filter((c) => c.category === 'tasks').length,
    },
    {
      page: 'tracking',
      label: 'Tracking',
      count: cases.filter((c) => c.category === 'tracking').length,
    },
    {
      page: 'conversations',
      label: 'Conversations',
      count: cases.filter((c) => c.category === 'conversations').length,
    },
  ];
  return (
    <aside className="sidebar">
      <button
        type="button"
        className="logo"
        aria-label="Unmail overview"
        title="Unmail"
        onClick={() => navigate('overview')}
      >
        <span className="interface-icon icon-mark" aria-hidden="true" />
        <span className="interface-icon icon-monogram" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="nav-search"
        title="Search (⌘K)"
        aria-label="Search mail"
        onClick={onSearch}
      >
        <span className="interface-icon icon-search" aria-hidden="true" />
      </button>
      <nav aria-label="Main navigation">
        {links.map((link) => (
          <button
            type="button"
            key={link.page}
            className={`nav-item ${page === link.page ? 'active' : ''}`}
            title={link.label}
            aria-label={`${link.label}${link.count ? ` (${link.count})` : ''}`}
            aria-current={page === link.page ? 'page' : undefined}
            onClick={() => navigate(link.page)}
          >
            <span
              className="interface-icon"
              style={{ maskImage: `url(/icons/${link.page}.svg)` }}
              aria-hidden="true"
            />
            <span className="nav-count">{link.count || ''}</span>
          </button>
        ))}
        <button
          type="button"
          className={`nav-item mail-nav ${page === 'mail' ? 'active' : ''}`}
          title="All mail"
          aria-label="All mail"
          onClick={() => navigate('mail')}
        >
          <span className="interface-icon icon-archive" aria-hidden="true" />
        </button>
      </nav>
      <div className="sidebar-bottom">
        <button
          type="button"
          className={`nav-item ${page === 'settings' ? 'active' : ''}`}
          title="Settings"
          aria-label="Settings"
          onClick={() => navigate('settings')}
        >
          <span className="interface-icon icon-settings" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="account-avatar"
          title={data?.account.email || 'Account'}
          aria-label="Manage accounts"
          onClick={onAccount}
        >
          {data?.account.name.charAt(0).toUpperCase() || 'F'}
        </button>
      </div>
    </aside>
  );
}
