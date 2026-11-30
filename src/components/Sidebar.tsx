import {
  Archive,
  CheckSquare2,
  Clock3,
  LayoutGrid,
  MessageCircle,
  Package,
  Search,
  Settings,
} from 'lucide-react';
import type { Page } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { useStore } from '../lib/store';

export function Sidebar({ onSearch, onAccount }: { onSearch: () => void; onAccount: () => void }) {
  const { data, page, navigate } = useStore();
  const cases = data?.cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain') || [];
  const links: { page: Page; label: string; icon: typeof LayoutGrid; count: number }[] = [
    {
      page: 'overview',
      label: 'Overview',
      icon: LayoutGrid,
      count: cases.filter((c) => c.category !== 'unimportant' && c.status !== 'seen').length,
    },
    {
      page: 'updates',
      label: 'Updates',
      icon: Clock3,
      count: cases.filter((c) => c.category === 'updates' && c.status === 'unseen').length,
    },
    {
      page: 'tasks',
      label: 'Tasks',
      icon: CheckSquare2,
      count: cases.filter((c) => c.category === 'tasks').length,
    },
    {
      page: 'tracking',
      label: 'Tracking',
      icon: Package,
      count: cases.filter((c) => c.category === 'tracking').length,
    },
    {
      page: 'conversations',
      label: 'Conversations',
      icon: MessageCircle,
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
        <img src="/favicon.svg" alt="" />
      </button>
      <button
        type="button"
        className="nav-search"
        title="Search (⌘K)"
        aria-label="Search mail"
        onClick={onSearch}
      >
        <Search size={21} />
      </button>
      <nav aria-label="Main navigation">
        {links.map(({ icon: Icon, ...link }) => (
          <button
            type="button"
            key={link.page}
            className={`nav-item ${page === link.page ? 'active' : ''}`}
            title={link.label}
            aria-label={`${link.label}${link.count ? ` (${link.count})` : ''}`}
            aria-current={page === link.page ? 'page' : undefined}
            onClick={() => navigate(link.page)}
          >
            <Icon size={20} strokeWidth={1.8} />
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
          <Archive size={20} strokeWidth={1.8} />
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
          <Settings size={21} />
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
