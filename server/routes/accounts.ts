import type { Express } from 'express';
import { z } from 'zod';
import { conversationCorrespondence, normalizeEmail } from '../../shared/conversationCorrespondence.ts';
import { config } from '../config.ts';
import { parseGmailAttachments, parseGmailMessage } from '../providers/gmail.ts';
import { PeopleContacts } from '../providers/people.ts';
import type { RouteContext } from './context.ts';

export function registerAccountsRoutes(app: Express, context: RouteContext) {
  const { store, gmail, sync, selected } = context;
  const contacts = new PeopleContacts(gmail);
  const loadImportMessage = async (id: string, messageId: string) => {
    const account = selected(id);
    if (account.demo) throw new Error('Select a connected Gmail account.');
    return { account, raw: await gmail.message(account.id, messageId) };
  };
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
    res.json(await contacts.forMailbox(account, emails));
  });
  app.get('/api/accounts/:id/contact-directory', async (req, res) => {
    const account = selected(req.params.id);
    if (account.demo || !account.senderPhotoSources?.length) return res.json({ saved: [], photos: {} });
    const emails = new Set<string>();
    for (const { people } of conversationCorrespondence({
      account,
      cases: store.cases(account.id),
      messages: store.messages(account.id),
      associations: store.associations(account.id),
    })) {
      for (const { email } of people) emails.add(email);
    }
    res.json(await contacts.forDirectory(account, emails));
  });
  app.patch('/api/accounts/:id/contact-name', (req, res) => {
    const account = selected(req.params.id);
    const { emails, name } = z
      .object({
        emails: z
          .array(
            z
              .string()
              .trim()
              .max(320)
              .refine((email) => email.indexOf('@') > 0 && !/[\r\n]/.test(email)),
          )
          .min(1)
          .max(100),
        name: z.string().trim().min(1).max(100),
      })
      .parse(req.body);
    store.saveContactName(account.id, [...new Set(emails.map(normalizeEmail))], name);
    res.json({ ok: true });
  });
  app.post('/api/accounts/:id/reset', async (req, res) => {
    if (!config.development)
      return res.status(404).json({ error: 'Mailbox reset is only available during development.' });
    const account = selected(req.params.id);
    await sync.withLock(account.id, async () => {
      store.resetMailbox(account.id);
      sync.clearImportProgress(account.id);
    });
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
      sync.clearImportProgress(account.id);
      contacts.forget(account.id);
    });
    res.json({ ok: true });
  });
  app.post('/api/accounts/:id/sync', async (req, res) =>
    res.json(await sync.sync(selected(req.params.id).id)),
  );
  app.get('/api/accounts/:id/import-candidates', async (req, res) => {
    const account = selected(req.params.id);
    const pageToken = z.string().optional().parse(req.query.pageToken);
    const listing = await sync.importCandidates(account.id, pageToken);
    const emails = new Set(listing.messages.map(({ fromEmail }) => normalizeEmail(fromEmail)));
    const photos: Record<string, string> = await contacts.forMailbox(account, emails);
    res.json({
      ...listing,
      messages: listing.messages.map((message) => {
        const email = normalizeEmail(message.fromEmail);
        return Object.hasOwn(photos, email) ? { ...message, photoUrl: photos[email] } : message;
      }),
    });
  });
  app.get('/api/accounts/:id/import-candidates/:messageId', async (req, res) => {
    const { messageId } = req.params;
    const { account, raw } = await loadImportMessage(req.params.id, messageId);
    const { htmlBody, ...message } = parseGmailMessage(raw, account.id, account.email);
    const html =
      htmlBody ??
      (message.bodyFormat === 'html' ? await gmail.messageHtml(account.id, messageId, raw) : null);
    res.json({ message, html: html || null });
  });
  app.get('/api/accounts/:id/import-candidates/:messageId/attachments/:attachmentId', async (req, res) => {
    const { messageId, attachmentId } = req.params;
    const { account, raw } = await loadImportMessage(req.params.id, messageId);
    const file = parseGmailAttachments(raw).find(({ id }) => id === attachmentId);
    if (!file) return res.status(404).json({ error: 'Attachment not found.' });
    const data = await gmail.attachmentData(account.id, messageId, file, raw);
    if (!data) return res.status(404).json({ error: 'Attachment not found.' });
    res.attachment(file.name).type(file.mimeType).send(data);
  });
  app.get('/api/accounts/:id/import', (req, res) =>
    res.json(sync.importProgress(selected(req.params.id).id)),
  );
  app.post('/api/accounts/:id/import', (req, res) => {
    const { messageIds } = z
      .object({ messageIds: z.array(z.string().min(1).max(128)).min(1).max(500) })
      .parse(req.body);
    res.status(202).json(sync.startImport(selected(req.params.id).id, messageIds));
  });
  app.post('/api/accounts/:id/backfill', async (req, res) => {
    const { count } = z.object({ count: z.number().int().min(1).max(500) }).parse(req.body);
    res.json(await sync.backfill(selected(req.params.id).id, count));
  });
}
