import { createApp } from './app.ts';
import { config } from './config.ts';
import { Gmail } from './providers/gmail.ts';
import { seedDemo } from './seed.ts';
import { SyncService } from './services/sync.ts';
import { Store } from './store.ts';

const store = new Store();
seedDemo(store);
const gmail = new Gmail(store);
const sync = new SyncService(store, gmail);
const app = createApp(store, gmail, sync);
const server = app.listen(config.port, '127.0.0.1', () =>
  console.log(`Unmail API: http://127.0.0.1:${config.port}`),
);
const interval = setInterval(() => {
  for (const a of store.accounts())
    if (!a.demo && a.connected && store.historyId(a.id) && !sync.isBusy(a.id))
      void sync.sync(a.id).catch((error) => console.error(`Sync failed for ${a.email}:`, error));
}, config.syncInterval);
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    clearInterval(interval);
    server.close(() => {
      store.close();
      process.exit(0);
    });
  });
