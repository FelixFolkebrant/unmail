import type { Express } from 'express';
import { z } from 'zod';
import { writeDraft } from '../providers/openrouter.ts';
import type { RouteContext } from './context.ts';

export function registerAiRoutes(app: Express, context: RouteContext) {
  const { store, gmail, selected, getCase } = context;
  app.post('/api/cases/:id/ai', async (req, res) => {
    const { instruction, draft, question } = z
      .object({
        instruction: z.string().trim().min(1).max(4000),
        draft: z.string().max(100_000).default(''),
        question: z.boolean().default(false),
      })
      .parse(req.body);
    const item = getCase(req.params.id);
    const messages = store.caseMessages(item);
    const text = await writeDraft(messages, draft, instruction, question);
    res.json({ text });
  });
  app.post('/api/cases/:id/gmail-draft', async (req, res) => {
    const { draft } = z.object({ draft: z.string().trim().min(1).max(100_000) }).parse(req.body);
    const item = getCase(req.params.id);
    if (selected(item.accountId).demo) throw new Error('Connect Gmail to save a Gmail draft.');
    const mail = store
      .caseMessages(item)
      .filter((m) => !m.outgoing)
      .at(-1);
    if (!mail) throw new Error('No incoming email to reply to.');
    const saved = await gmail.createDraft(item.accountId, mail, draft, item.gmailDraftId);
    store.saveCase({ ...getCase(item.id), draft, gmailDraftId: saved.id });
    res.json({
      url: `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(selected(item.accountId).email)}#drafts`,
    });
  });
}
