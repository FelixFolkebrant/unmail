import { clsx } from 'clsx';
import type { Page } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { useStore } from '../lib/store';

function navItemClass(active: boolean) {
  return clsx(
    'nav-item relative flex h-[44px] w-[64px] shrink-0 items-center justify-center rounded-r-control px-[4px] py-0 mobile:w-[54px]',
    active ? 'bg-slate text-paper' : 'text-icon [&:hover]:bg-soft',
  );
}

export function Sidebar({ onAccount }: { onAccount: () => void }) {
  const { data, page, navigate } = useStore();
  const cases = data?.cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain') || [];
  const links: { page: Page; label: string; count?: number }[] = [
    { page: 'overview', label: 'Overview' },
    {
      page: 'updates',
      label: 'Updates',
      count: cases.filter((c) => c.category === 'updates' && c.status === 'unseen').length,
    },
    { page: 'tasks', label: 'Tasks', count: cases.filter((c) => c.category === 'tasks').length },
    { page: 'tracking', label: 'Tracking', count: cases.filter((c) => c.category === 'tracking').length },
    {
      page: 'conversations',
      label: 'Conversations',
      count: cases.filter((c) => c.category === 'conversations').length,
    },
  ];
  return (
    <aside
      className={clsx(
        'sidebar z-20 flex flex-col items-center bg-paper pt-[24px] pb-[31px] mobile:py-[20px] short:overflow-y-auto short:py-row',
        page === 'conversations' && 'border-r border-line',
      )}
    >
      <button
        type="button"
        className="logo relative size-[30px] p-0"
        aria-label="Unmail overview"
        title="Unmail"
        onClick={() => navigate('overview')}
      >
        <span className="interface-icon icon-mark" aria-hidden="true" />
        <span className="interface-icon icon-monogram" aria-hidden="true" />
      </button>
      <nav
        className="mt-[40px] flex flex-col gap-row mobile:gap-[7px] short:mt-[16px] short:gap-[4px]"
        aria-label="Main navigation"
      >
        {links.map((link) => (
          <button
            type="button"
            key={link.page}
            className={navItemClass(page === link.page)}
            title={link.label}
            aria-label={`${link.label}${link.count ? ` (${link.count})` : ''}`}
            aria-current={page === link.page ? 'page' : undefined}
            onClick={() => navigate(link.page)}
          >
            <span
              className={clsx(
                'interface-icon',
                link.page === 'conversations' && page !== link.page && 'text-ink',
              )}
              style={{ maskImage: `url(/icons/${link.page}.svg)` }}
              aria-hidden="true"
            />
            {link.count !== undefined && (
              <span className="absolute start-[calc(50%+13px)] top-1/2 min-w-[7px] -translate-y-1/2 text-[10px] leading-none tabular-nums">
                {link.count || ''}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="mt-auto flex flex-col items-center gap-[28px] pt-[20px] mobile:gap-[18px] short:gap-[10px]">
        <button
          type="button"
          className={navItemClass(page === 'mail')}
          title="All mail"
          aria-label="All mail"
          onClick={() => navigate('mail')}
        >
          <span className="interface-icon icon-archive" aria-hidden="true" />
        </button>
        <div className="w-[32px] border-t border-line" />
        <button
          type="button"
          className={navItemClass(page === 'settings')}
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
