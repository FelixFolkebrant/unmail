import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Bootstrap, Case, Page, Project } from '../../shared/types';
import { api, LoggedMailboxRequestError } from './api';

type CaseUpdate = Partial<Omit<Case, 'dueAt' | 'snoozedUntil'>> & {
  dueAt?: string | null;
  snoozedUntil?: string | null;
};
type Notice = { id: number; text: string; error?: boolean; undo?: () => void; closing?: boolean };
interface StoreContext {
  data: Bootstrap | null;
  senderPhotos: Record<string, string>;
  projectsForCase: ReadonlyMap<string, Project[]>;
  loading: boolean;
  error: string;
  accountId: string;
  selectAccount: (id: string) => void;
  refresh: () => Promise<void>;
  mutate: <T>(path: string, body?: unknown, method?: string) => Promise<T>;
  patch: (item: Case, patch: CaseUpdate, message?: string) => Promise<void>;
  notify: (text: string, error?: boolean, undo?: () => void) => void;
  notices: Notice[];
  dismiss: (id: number) => void;
  dismissedMailboxErrors: ReadonlySet<number>;
  dismissMailboxError: (id: number) => void;
  page: Page;
  selectedId: string;
  section: string;
  navigationKey: number;
  navigate: (page: Page, id?: string, section?: string) => void;
}
const Context = createContext<StoreContext | null>(null);
const noSenderPhotos: Record<string, string> = {};
function readRoute() {
  const [page, id = '', section = ''] = location.hash.slice(1).split('/');
  if (page === 'projects' && !id) return { page: 'overview' as const, id, section: '' };
  return {
    page: ([
      'overview',
      'tasks',
      'tracking',
      'updates',
      'conversations',
      'mail',
      'projects',
      'settings',
    ].includes(page)
      ? page
      : 'overview') as Page,
    id: decodeURIComponent(id),
    section,
  };
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const params = new URLSearchParams(location.search);
  const [accountId, setAccountId] = useState(
    () => params.get('account') || localStorage.getItem('unmail-account') || 'demo',
  );
  const [data, setData] = useState<Bootstrap | null>(null);
  const [photos, setPhotos] = useState<{ accountId: string; urls: Record<string, string> }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [route, setRoute] = useState(readRoute);
  const [navigationKey, setNavigationKey] = useState(0);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [dismissedMailboxErrors, setDismissedMailboxErrors] = useState<Set<number>>(() => new Set());
  const generation = useRef(0);
  const activeAccount = useRef(accountId);
  activeAccount.current = accountId;
  const dismiss = useCallback((id: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setNotices((prev) => prev.filter((notice) => notice.id !== id));
      return;
    }
    setNotices((prev) => prev.map((notice) => (notice.id === id ? { ...notice, closing: true } : notice)));
    window.setTimeout(() => setNotices((prev) => prev.filter((notice) => notice.id !== id)), 80);
  }, []);
  const notify = useCallback(
    (text: string, error = false, undo?: () => void) => {
      const id = Date.now() + Math.random();
      setNotices((prev) => [...prev.slice(-3), { id, text, error, undo }]);
      window.setTimeout(() => dismiss(id), error ? 10000 : 6000);
    },
    [dismiss],
  );
  const refresh = useCallback(async () => {
    if (activeAccount.current !== accountId) return;
    const requestId = ++generation.current;
    try {
      const next = await api<Bootstrap>(`/bootstrap?accountId=${encodeURIComponent(accountId)}`);
      if (requestId === generation.current && activeAccount.current === accountId) {
        setData(next);
        setError('');
        localStorage.setItem('unmail-account', next.account.id);
      }
    } catch (e) {
      if (requestId === generation.current && activeAccount.current === accountId) {
        if (accountId !== 'demo' && e instanceof Error && e.message === 'Account not found.') {
          setAccountId('demo');
          localStorage.setItem('unmail-account', 'demo');
        } else setError(e instanceof Error ? e.message : 'Could not load mailbox.');
      }
    } finally {
      if (requestId === generation.current && activeAccount.current === accountId) setLoading(false);
    }
  }, [accountId]);
  useEffect(() => {
    setLoading(true);
    setData(null);
    void refresh();
    const interval = window.setInterval(() => void refresh(), 15000);
    return () => {
      clearInterval(interval);
      generation.current++;
    };
  }, [refresh]);
  const photosEnabled = data?.account.id === accountId && Boolean(data.account.senderPhotoSources?.length);
  const messageCount = data?.messages.length;
  useEffect(() => {
    if (!photosEnabled || !messageCount) return;
    let cancelled = false;
    const loadPhotos = () => {
      void api<Record<string, string>>(`/accounts/${encodeURIComponent(accountId)}/sender-photos`)
        .then((urls) => {
          if (!cancelled) setPhotos({ accountId, urls });
        })
        .catch(ignoreError);
    };
    loadPhotos();
    const interval = window.setInterval(loadPhotos, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [accountId, photosEnabled, messageCount]);
  useEffect(() => {
    const listener = () => {
      setRoute(readRoute());
      setNavigationKey((key) => key + 1);
    };
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const error = params.get('error');
    if (error) notify(error, true);
    if (params.has('error') || params.has('account'))
      history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }, [notify]); // OAuth return is consumed once.
  const selectAccount = (id: string) => {
    localStorage.setItem('unmail-account', id);
    setAccountId(id);
  };
  const navigate = (page: Page, id = '', section = '') => {
    location.hash = `${page}${id ? `/${encodeURIComponent(id)}` : ''}${section ? `/${section}` : ''}`;
    setRoute({ page, id, section });
    setNavigationKey((key) => key + 1);
  };
  const mutate = async <T,>(path: string, body?: unknown, method?: string) => {
    try {
      const result = await api<T>(path, body, method);
      await refresh();
      return result;
    } catch (e) {
      if (e instanceof LoggedMailboxRequestError) {
        setDismissedMailboxErrors((ids) => {
          if (!ids.has(e.id)) return ids;
          const next = new Set(ids);
          next.delete(e.id);
          return next;
        });
        await refresh();
      } else notify(e instanceof Error ? e.message : 'Request failed.', true);
      throw e;
    }
  };
  const patch = async (item: Case, update: CaseUpdate, message?: string) => {
    await mutate(`/cases/${item.id}`, update, 'PATCH');
    if (message) {
      const previous = Object.fromEntries(
        Object.keys(update).map((key) => [key, item[key as keyof Case] ?? null]),
      );
      if (update.category) previous.status = item.status;
      notify(message, false, () => {
        void mutate(`/cases/${item.id}`, previous, 'PATCH').catch(() => {});
      });
    }
  };
  const projectsForCase = useMemo(() => {
    const index = new Map<string, Project[]>();
    const cases = new Map(data?.associations.map(({ threadId, caseId }) => [threadId, caseId]));
    for (const project of data?.projects || []) {
      for (const caseId of new Set(project.threadIds.map((id) => cases.get(id)))) {
        if (!caseId) continue;
        const projects = index.get(caseId) || [];
        projects.push(project);
        index.set(caseId, projects);
      }
    }
    return index;
  }, [data?.associations, data?.projects]);
  return (
    <Context.Provider
      value={{
        data,
        projectsForCase,
        senderPhotos: photosEnabled && photos?.accountId === accountId ? photos.urls : noSenderPhotos,
        loading,
        error,
        accountId,
        selectAccount,
        refresh,
        mutate,
        patch,
        notify,
        notices,
        dismiss,
        dismissedMailboxErrors,
        dismissMailboxError: (id) => setDismissedMailboxErrors((ids) => new Set(ids).add(id)),
        page: route.page,
        selectedId: route.id,
        section: route.section,
        navigationKey,
        navigate,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const context = useContext(Context);
  if (!context) throw new Error('StoreProvider is missing.');
  return context;
}
export const ignoreError = () => {};
