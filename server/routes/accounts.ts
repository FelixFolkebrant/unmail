import type { Express } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import { PeoplePhotos } from '../providers/people.ts';
import type { RouteContext } from './context.ts';

export function registerAccountsRoutes(app: Express, context: RouteContext) {
  const { store, gmail, sync, selected } = context;
  const peoplePhotos = new PeoplePhotos(gmail);
  app.get('/api/accounts/:id/errors', (req, res) =>
    res.json(store.mailboxErrors(selected(req.params.id).id)),
  );
  app.get('/api/accounts/:id/sender-photos', async (req, res) => {
    const account = selected(req.params.id);
    if (account.demo || !account.senderPhotoSources?.length) return res.json({});
    const emails = new Set(
      [
        ...store.messages(account.id).map((message) => message.fromEmail),
        ...store.cases(account.id).map((item) => item.email),
      ].map((email) => email.trim().toLowerCase()),
    );
    res.json(await peoplePhotos.forMailbox(account, emails));
  });
  app.post('/api/accounts/:id/reset', async (req, res) => {
    if (!config.development)
      return res.status(404).json({ error: 'Mailbox reset is only available during development.' });
    const account = selected(req.params.id);
    await sync.withLock(account.id, async () => store.resetMailbox(account.id));
    res.json({ ok: true });
  });
  app.delete('/api/accounts/:id', async (req, res) => {
    const account = selected(req.params.id);
    if (account.demo) throw new Error('The demo account cannot be disconnected.');
    await sync.withLock(account.id, async () => {
      const token = store.tokens(account.id).refresh_token;
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(15_000),
      }).then((r) => {
        if (!r.ok && r.status !== 400) throw new Error('Google could not revoke access. Try again.');
      });
      store.removeAccount(account.id);
      peoplePhotos.forget(account.id);
    });
    res.json({ ok: true });
  });
  app.post('/api/accounts/:id/sync', async (req, res) =>
    res.json(await sync.sync(selected(req.params.id).id)),
  );
  app.post('/api/accounts/:id/backfill', async (req, res) => {
    const { count } = z.object({ count: z.number().int().min(1).max(500) }).parse(req.body);
    res.json(await sync.backfill(selected(req.params.id).id, count));
  });
}
