import type { Gmail } from '../providers/gmail.ts';
import type { SyncService } from '../services/sync.ts';
import type { Store } from '../store.ts';
export function routeContext(store: Store, gmail: Gmail, sync: SyncService) {
  const selected = (id: unknown) => {
    const account = store.account(typeof id === 'string' ? id : 'demo');
    if (!account) throw new Error('Account not found.');
    return account;
  };
  const getCase = (id: string) => {
    const item = store.case(id);
    if (!item) throw new Error('Case not found.');
    return item;
  };
  return { store, gmail, sync, selected, getCase };
}
export type RouteContext = ReturnType<typeof routeContext>;
