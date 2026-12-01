import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { z } from 'zod';
import { config } from './config.ts';
import { Drive } from './providers/drive.ts';
import type { Gmail } from './providers/gmail.ts';
import { registerAccountsRoutes } from './routes/accounts.ts';
import { registerAiRoutes } from './routes/ai.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerCasesRoutes } from './routes/cases.ts';
import { routeContext } from './routes/context.ts';
import { registerDocumentsRoutes } from './routes/documents.ts';
import { registerProjectsRoutes } from './routes/projects.ts';
import { LoggedMailboxError, type SyncService } from './services/sync.ts';
import type { Store } from './store.ts';

export function createApp(store: Store, gmail: Gmail, sync: SyncService) {
  const context = routeContext(store, gmail, sync);
  const drive = new Drive(gmail);
  const { selected } = context;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    const origin = req.get('origin');
    if (origin && origin !== config.origin)
      return res.status(403).json({ error: 'Request origin is not allowed.' });
    if (!['GET', 'HEAD'].includes(req.method) && req.get('sec-fetch-site') === 'cross-site')
      return res.status(403).json({ error: 'Cross-site request denied.' });
    next();
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/accounts/:accountId/messages/:id/html', async (req, res) => {
    const account = selected(req.params.accountId);
    const id = req.params.id;
    const mail = store.message(account.id, id);
    if (!mail) return res.status(404).json({ error: 'Message not found.' });
    const cached = store.messageHtml(account.id, id);
    if (cached !== null || account.demo || mail.bodyFormat === 'text') {
      return res.json({ html: cached || null });
    }
    const html = await gmail.messageHtml(account.id, id);
    // An empty string records that Gmail has no HTML part for this message.
    store.saveMessageHtml(account.id, id, html);
    return res.json({ html: html || null });
  });
  app.get('/api/bootstrap', (req, res) => {
    const account = selected(req.query.accountId);
    const error = store.activeMailboxError(account);
    res.json({
      accounts: store.accounts(),
      account,
      cases: store.cases(account.id),
      messages: store.messages(account.id),
      associations: store.associations(account.id),
      merges: store.merges(account.id),
      projects: store.projects(account.id),
      contactNames: store.contactNames(account.id),
      mailboxError: error && {
        id: error.id,
        summary: error.summary,
        lastSeenAt: error.lastSeenAt,
        attempts: error.attempts,
      },
      config: {
        development: config.development,
        google: Boolean(config.googleId.trim() && config.googleSecret.trim()),
        openrouter: Boolean(config.openrouterKey.trim()),
      },
    });
  });
  registerAuthRoutes(app, context);
  registerAccountsRoutes(app, context);
  registerCasesRoutes(app, context);
  registerDocumentsRoutes(app, context);
  registerProjectsRoutes(app, context, drive);
  registerAiRoutes(app, context, drive);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  if (existsSync(resolve('dist/index.html'))) {
    app.use('/assets', express.static(resolve('dist/assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(resolve('dist')));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
  }
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message =
      error instanceof z.ZodError
        ? error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        : error instanceof Error
          ? error.message
          : 'Something went wrong.';
    res
      .status(400)
      .json({ error: message, ...(error instanceof LoggedMailboxError && { mailboxErrorId: error.id }) });
  });
  return app;
}
