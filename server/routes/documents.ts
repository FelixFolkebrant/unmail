import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import type { RouteContext } from './context.ts';

export function registerDocumentsRoutes(app: Express, context: RouteContext) {
  const { store, gmail, selected, getCase } = context;
  app.post('/api/cases/:id/documents', (req, res) => {
    const input = z
      .object({
        name: z.string().min(1).max(255),
        mimeType: z.string().max(200),
        base64: z.string().max(7_000_000),
      })
      .parse(req.body);
    const item = getCase(req.params.id);
    const data = Buffer.from(input.base64, 'base64');
    if (data.length > 5 * 1024 * 1024) throw new Error('Files must be 5 MB or smaller.');
    const doc = {
      id: randomUUID(),
      name: input.name,
      mimeType: input.mimeType || 'application/octet-stream',
      size: data.length,
    };
    mkdirSync(join(config.dataDir, 'files'), { recursive: true });
    writeFileSync(join(config.dataDir, 'files', doc.id), data, { mode: 0o600 });
    store.saveCase({ ...item, documents: [...item.documents, doc] });
    res.json(doc);
  });
  app.get('/api/cases/:id/documents/:documentId', (req, res) => {
    const item = getCase(req.params.id);
    const doc = item.documents.find((d) => d.id === req.params.documentId);
    if (!doc) return res.status(404).json({ error: 'File not found.' });
    res
      .attachment(doc.name)
      .type(doc.mimeType)
      .send(readFileSync(join(config.dataDir, 'files', doc.id)));
  });
  app.delete('/api/cases/:id/documents/:documentId', (req, res) => {
    const item = getCase(req.params.id);
    const doc = item.documents.find((d) => d.id === req.params.documentId);
    if (!doc) throw new Error('File not found.');
    store.saveCase({ ...item, documents: item.documents.filter((d) => d.id !== doc.id) });
    // Keep the file if a reversible merge snapshot still references it.
    res.json({ ok: true });
  });
  app.get('/api/accounts/:accountId/messages/:id/attachments/:attachmentId', async (req, res) => {
    const mail = store.message(selected(req.params.accountId).id, req.params.id);
    const doc = mail?.attachments.find((d) => d.id === req.params.attachmentId);
    if (!doc?.gmailAttachmentId) return res.status(404).json({ error: 'Attachment not found.' });
    const data = await gmail.call<{ data: string }>(
      req.params.accountId,
      `messages/${encodeURIComponent(req.params.id)}/attachments/${encodeURIComponent(doc.gmailAttachmentId)}`,
    );
    res.attachment(doc.name).type(doc.mimeType).send(Buffer.from(data.data, 'base64url'));
  });
}
