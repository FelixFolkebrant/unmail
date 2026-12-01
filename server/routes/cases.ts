import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { type Case, categories } from '../../shared/types.ts';
import { requireCredentials } from '../config.ts';
import { draftDriveFiles } from '../providers/drive.ts';
import { relatedCases } from '../services/cases.ts';
import type { RouteContext } from './context.ts';

export function registerCasesRoutes(app: Express, context: RouteContext) {
  const { store, sync, selected, getCase } = context;
  const statusSchema = z.enum(['unseen', 'seen', 'open', 'waiting', 'completed', 'resolved', 'uncertain']);
  const patchSchema = z
    .object({
      category: z.enum(categories).optional(),
      status: statusSchema.optional(),
      draft: z.string().max(100_000).optional(),
      draftDriveFiles: draftDriveFiles.optional(),
      snoozedUntil: z.iso.datetime({ offset: true }).nullable().optional(),
      dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
    })
    .strict();
  app.patch('/api/cases/:id', async (req, res) => {
    const patch = patchSchema.parse(req.body);
    const initial = getCase(req.params.id);
    const update = async () => {
      const item = getCase(req.params.id);
      const categoryChanged = patch.category !== undefined && patch.category !== item.category;
      const buildNext = (current: Case): Case => ({
        ...current,
        ...patch,
        dueAt: patch.dueAt === null ? undefined : (patch.dueAt ?? current.dueAt),
        snoozedUntil: patch.snoozedUntil === null ? undefined : (patch.snoozedUntil ?? current.snoozedUntil),
        status:
          patch.status ||
          (patch.category ? (patch.category === 'updates' ? 'unseen' : 'open') : current.status),
        ...(patch.category ? { manualCategory: true, confidence: 1 } : {}),
      });
      let next = buildNext(item);
      if (patch.category || (item.status === 'uncertain' && patch.status !== undefined)) {
        if (!selected(item.accountId).demo) {
          await sync.trackFailure(
            item.accountId,
            'Change category',
            'Unmail couldn’t update labels in Gmail.',
            async () => {
              requireCredentials('google');
              await sync.applyCategory(item, next.category, next.status === 'uncertain');
            },
          );
        } else
          for (const m of store.caseMessages(item))
            store.saveMessage({
              ...m,
              inInbox: next.category !== 'unimportant',
              labels: [`Unmail/${next.category}`],
            });
      }
      // Provider calls may overlap incoming mail or a note edit; preserve the latest record.
      next = buildNext(getCase(item.id));
      if (categoryChanged && next.category !== 'conversations') {
        next.draft = '';
        next.draftDriveFiles = undefined;
      }
      store.transaction(() => {
        store.saveCase(next);
        if (patch.category && !selected(item.accountId).demo) store.queueLabels(next);
      });
      res.json(next);
    };
    if (patch.category || (initial.status === 'uncertain' && patch.status !== undefined))
      await sync.withLock(initial.accountId, update);
    else await update();
  });
  app.get('/api/cases/:id/related', (req, res) => res.json(relatedCases(store, getCase(req.params.id))));
  const requireGmail = (accountId: string) => {
    if (!selected(accountId).demo) requireCredentials('google');
  };
  const flushAfterMerge = (accountId: string, operation: string) =>
    sync.trackFailure(accountId, operation, 'Unmail couldn’t update labels in Gmail.', () =>
      sync.flushLabels(accountId),
    );
  app.post('/api/cases/:id/merge', async (req, res) => {
    const { sourceId } = z.object({ sourceId: z.string() }).parse(req.body);
    const target = getCase(req.params.id);
    await sync.withLock(target.accountId, async () => {
      requireGmail(target.accountId);
      const result = store.merge(target, getCase(sourceId));
      await flushAfterMerge(target.accountId, 'Merge mail');
      res.json(result);
    });
  });
  app.post('/api/merges/:id/undo', async (req, res) => {
    const { source } = store.mergeSnapshot(req.params.id);
    await sync.withLock(source.accountId, async () => {
      requireGmail(source.accountId);
      const result = store.undoMerge(req.params.id);
      await flushAfterMerge(source.accountId, 'Undo mail merge');
      res.json(result);
    });
  });
  app.post('/api/cases/:id/classification-preview', async (req, res) => {
    const item = getCase(req.params.id);
    const { messageId } = z.strictObject({ messageId: z.string().min(1).optional() }).parse(req.body);
    res.json(await sync.previewClassification(item, messageId));
  });
  app.post('/api/cases/:id/reclassify', async (req, res) => {
    const item = getCase(req.params.id);
    if (selected(item.accountId).demo) throw new Error('Choose a category manually in the demo mailbox.');
    res.json(await sync.reclassify(item));
  });
  app.post('/api/cases/:id/notes', (req, res) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(10_000) }).parse(req.body);
    const item = getCase(req.params.id);
    const note = { id: randomUUID(), text, createdAt: new Date().toISOString() };
    store.saveCase({ ...item, notes: [...item.notes, note] });
    res.json(note);
  });
  app.delete('/api/cases/:id/notes/:noteId', (req, res) => {
    const item = getCase(req.params.id);
    store.saveCase({ ...item, notes: item.notes.filter((n) => n.id !== req.params.noteId) });
    res.json({ ok: true });
  });
}
