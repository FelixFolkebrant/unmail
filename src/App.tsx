import { AlertCircle, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccountDialog } from './components/AccountDialog';
import { SearchDialog } from './components/SearchDialog';
import { Sidebar } from './components/Sidebar';
import { Button, IconButton } from './components/ui';
import { AllMail } from './features/AllMail';
import { Conversations } from './features/Conversations';
import { Overview } from './features/Overview';
import { ProjectPage } from './features/Projects';
import { Settings } from './features/Settings';
import { Tasks } from './features/Tasks';
import { TrackingView } from './features/Tracking';
import { Updates } from './features/Updates';
import { useMobileDetailScroll } from './lib/navigation';
import { useStore } from './lib/store';
import { usePresence } from './lib/usePresence';

export default function App() {
  useMobileDetailScroll();
  const {
    data,
    accountId,
    loading,
    error,
    page,
    selectedId,
    navigate,
    notices,
    dismiss,
    dismissedMailboxErrors,
    dismissMailboxError,
    refresh,
  } = useStore();
  const [search, setSearch] = useState(false);
  const [account, setAccount] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const previousPage = useRef(page);
  useLayoutEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const main = ref.current?.querySelector('main');
    if (!main) return;
    const animation = main.animate(
      [
        { opacity: 0.85, translate: '0 4px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 140, easing: 'ease-out' },
    );
    return () => animation.cancel();
  }, [page]);
  const mailboxError = data?.account.id === accountId ? data.mailboxError : undefined;
  const showMailboxError =
    mailboxError &&
    !dismissedMailboxErrors.has(mailboxError.id) &&
    !(page === 'settings' && selectedId === 'errors');
  const mailboxErrorPresent = usePresence(Boolean(showMailboxError), 80);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        ((e.metaKey || e.ctrlKey) && e.key === 'k') ||
        (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName))
      ) {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const project = page === 'projects' ? data?.projects?.find(({ id }) => id === selectedId) : undefined;
  const view =
    page === 'tasks' ? (
      <Tasks />
    ) : page === 'updates' ? (
      <Updates />
    ) : page === 'tracking' ? (
      <TrackingView />
    ) : page === 'conversations' ? (
      <Conversations />
    ) : page === 'mail' ? (
      <AllMail />
    ) : project ? (
      <ProjectPage key={project.id} project={project} />
    ) : page === 'settings' ? (
      <Settings key={data?.account.id} />
    ) : (
      <Overview />
    );
  return (
    <div ref={ref} data-page={page} className="app">
      <Sidebar onAccount={() => setAccount(true)} onSearch={() => setSearch(true)} />
      {loading && !data ? (
        <div className="app-loading">
          <LoaderCircle className="motion-safe:animate-spin" size={25} />
          <span>Loading mailbox…</span>
        </div>
      ) : error ? (
        <div className="app-error">
          <AlertCircle size={25} />
          <h2>Couldn’t load your mailbox</h2>
          <p>{error}</p>
          <Button onClick={() => void refresh()}>
            <RotateCcw size={15} />
            Retry
          </Button>
        </div>
      ) : (
        view
      )}
      {search && <SearchDialog onClose={() => setSearch(false)} />}
      {account && <AccountDialog onClose={() => setAccount(false)} />}
      <div className="toast-stack" aria-live="polite">
        {mailboxErrorPresent && mailboxError && (
          <div
            className="toast error mailbox-toast"
            data-open={Boolean(showMailboxError)}
            inert={!showMailboxError}
            aria-hidden={!showMailboxError || undefined}
          >
            <AlertCircle size={17} aria-hidden="true" />
            <span>{mailboxError.summary}</span>
            <button
              type="button"
              onClick={() => {
                dismissMailboxError(mailboxError.id);
                navigate('settings', 'errors');
              }}
            >
              See more
            </button>
            <IconButton
              label="Dismiss mailbox notification"
              onClick={() => dismissMailboxError(mailboxError.id)}
            >
              <X size={15} />
            </IconButton>
          </div>
        )}
        {notices.map((n) => (
          <div
            className={`toast ${n.error ? 'error' : ''}`}
            key={n.id}
            data-open={!n.closing}
            inert={n.closing}
            aria-hidden={n.closing || undefined}
          >
            <span>{n.text}</span>
            {n.undo && (
              <button
                type="button"
                onClick={() => {
                  n.undo?.();
                  dismiss(n.id);
                }}
              >
                Undo
              </button>
            )}
            <IconButton label="Dismiss notification" onClick={() => dismiss(n.id)}>
              <X size={15} />
            </IconButton>
          </div>
        ))}
      </div>
    </div>
  );
}
