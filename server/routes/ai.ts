import type { Express } from 'express';
import { z } from 'zod';
import { attachmentBudget, type Drive } from '../providers/drive.ts';
import { writeDraft } from '../providers/openrouter.ts';
import type { RouteContext } from './context.ts';
import { projectInAccount, requireDrive } from './projects.ts';

export function registerAiRoutes(app: Express, context: RouteContext, drive: Drive) {
  const { store, gmail, selected, getCase } = context;
  const saving = new Set<string>();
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
    const { draft } = z.object({ draft: z.string().trim().max(100_000) }).parse(req.body);
    const item = getCase(req.params.id);
    const account = selected(item.accountId);
    if (account.demo) throw new Error('Connect Gmail to save a Gmail draft.');
    const files = item.draftDriveFiles || [];
    if (!draft && !files.length) throw new Error('Write a reply or attach a file first.');
    const mail = store
      .caseMessages(item)
      .filter((m) => !m.outgoing)
      .at(-1);
    if (!mail) throw new Error('No incoming email to reply to.');
    if (saving.has(item.id)) throw new Error('A Gmail draft is already being saved. Try again shortly.');
    saving.add(item.id);
    try {
      const attachments = [];
      let remaining = attachmentBudget;
      if (files.length) requireDrive(account);
      for (const file of files) {
        const project = projectInAccount(store, account.id, file.projectId);
        const linked = file.folderId
          ? project.folders.some((folder) => folder.id === file.folderId)
          : project.files?.some((entry) => entry.id === file.fileId);
        if (!linked)
          throw new Error(
            `The Drive link for “${file.name}” was removed. Remove the attachment and try again.`,
          );
        const attachment = await drive.download(account.id, file, remaining);
        remaining -= attachment.bytes.length;
        attachments.push(attachment);
      }
      const current = getCase(item.id);
      const saved = await gmail.createDraft(account.id, mail, draft, current.gmailDraftId, attachments);
      const latest = getCase(item.id);
      store.saveCase({
        ...latest,
        draft: latest.draft === item.draft ? draft : latest.draft,
        gmailDraftId: saved.id,
      });
      res.json({
        url: `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account.email)}#drafts`,
      });
    } finally {
      saving.delete(item.id);
    }
  });
}
