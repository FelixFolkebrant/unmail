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
        <img src="/icons/mark.svg" alt="" />
        <img src="/icons/monogram.svg" alt="" />
      </button>
      <button
        type="button"
        className="nav-search"
        title="Search (⌘K)"
        aria-label="Search mail"
        onClick={onSearch}
      >
        <img src="/icons/search.svg" alt="" />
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
            <img src={`/icons/${link.page}.svg`} alt="" />
            <span>{link.count || ''}</span>
          </button>
        ))}
        <button
          type="button"
          className={`nav-item mail-nav ${page === 'mail' ? 'active' : ''}`}
          title="All mail"
          aria-label="All mail"
          onClick={() => navigate('mail')}
        >
          <img src="/icons/archive.svg" alt="" />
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
          <img src="/icons/settings.svg" alt="" />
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
