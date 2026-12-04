import { z } from 'zod';
import type {
  Case,
  ClassificationPreview,
  MailImportListing,
  MailImportProgress,
} from '../../shared/types.ts';
import { requireCredentials } from '../config.ts';
import {
  type Gmail,
  type GmailHistory,
  type GmailMessage,
  parseGmailAttachments,
  parseGmailMessage,
  shouldArchive,
} from '../providers/gmail.ts';
import { ProviderError } from '../providers/http.ts';
import { classify, classifyWithJev } from '../providers/openrouter.ts';
import type { Store } from '../store.ts';
import { ingest, resolveCaseArrival } from './cases.ts';

type Step = { summary: string; notFound?: string; reference?: string };
const gmailPageSize = 100;
const importPageSize = 25;
const importCursor = z.tuple([
  z.string().nullable(),
  z
    .number()
    .int()
    .min(0)
    .max(gmailPageSize - 1),
]);
class MailboxStepError extends Error {
  constructor(
    readonly step: Step,
    readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : 'Mailbox operation failed.', { cause });
  }
}
export class LoggedMailboxError extends Error {
  constructor(
    message: string,
    readonly id: number,
  ) {
    super(message);
  }
}

async function atStep<T>(step: Step, work: () => T | Promise<T>) {
  try {
    return await work();
  } catch (error) {
    throw new MailboxStepError(step, error);
  }
}

export class SyncService {
  private locks = new Set<string>();
  private imports = new Map<string, MailImportProgress>();
  constructor(
    private store: Store,
    private gmail: Gmail,
  ) {}
  isBusy(id: string) {
    return this.locks.has(id);
  }
  async withLock<T>(id: string, work: () => Promise<T>) {
    if (this.locks.has(id)) throw new Error('A sync is already running for this account.');
    this.locks.add(id);
    try {
      return await work();
    } finally {
      this.locks.delete(id);
    }
  }
  async flushLabels(accountId: string) {
    if (this.store.account(accountId)?.demo) return;
    for (const caseId of this.store.labelJobs(accountId)) {
      const item = this.store.case(caseId);
      if (item) await this.applyCategory(item, item.category, item.status === 'uncertain');
      this.store.finishLabels(caseId);
    }
  }
  applyCategory(item: Case, category: Case['category'], uncertain: boolean) {
    return atStep({ summary: 'Unmail couldn’t update labels in Gmail.', reference: `Case ${item.id}` }, () =>
      this.gmail.applyCategory(
        item.accountId,
        this.store.caseMessages(item).filter((mail) => !mail.contextOnly),
        category,
        uncertain,
      ),
    );
  }
  private isImported(accountId: string, id: string) {
    const mail = this.store.message(accountId, id);
    return mail !== undefined && !mail.contextOnly;
  }
  async process(accountId: string, id: string) {
    requireCredentials('google', 'openrouter');
    if (this.isImported(accountId, id)) return false;
    const account = this.store.account(accountId);
    if (!account) throw new Error('Account disconnected.');
    const raw = await atStep(
      {
        summary: 'Unmail couldn’t load a message from Gmail.',
        notFound: 'Gmail couldn’t find a message Unmail tried to import.',
        reference: `Gmail message ${id}`,
      },
      () => this.gmail.message(accountId, id),
    );
    if (raw.labelIds?.some((l) => ['DRAFT', 'TRASH', 'SPAM'].includes(l))) return false;
    const mail = parseGmailMessage(raw, accountId, account.email);
    const previous = this.store.caseForThread(accountId, mail.threadId);
    const thread = await atStep(
      {
        summary: 'Unmail couldn’t load a conversation from Gmail.',
        notFound: 'Gmail couldn’t find a conversation Unmail tried to load.',
        reference: `Gmail thread ${mail.threadId}`,
      },
      () =>
        this.gmail.call<{ messages: GmailMessage[] }>(
          accountId,
          `threads/${encodeURIComponent(mail.threadId)}?format=full`,
        ),
    );
    const context = thread.messages
      .filter((m) => m.id !== id && !m.labelIds?.includes('DRAFT'))
      .map((m) => parseGmailMessage(m, accountId, account.email))
      .filter((m) => m.receivedAt <= mail.receivedAt)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    const extraction = await atStep(
      { summary: 'Unmail couldn’t categorize an incoming message.', reference: `Gmail message ${id}` },
      () => classify([...context, mail], previous),
    );
    ingest(this.store, mail, extraction);
    // Cache older thread context for the reader without classifying it again.
    for (const older of context)
      if (!this.store.message(accountId, older.id)) this.store.saveMessage({ ...older, contextOnly: true });
    await this.flushLabels(accountId);
    return true;
  }
  async trackFailure<T>(accountId: string, operation: string, summary: string, work: () => Promise<T>) {
    try {
      return await work();
    } catch (failure) {
      const step = failure instanceof MailboxStepError ? failure.step : undefined;
      const error = failure instanceof MailboxStepError ? failure.cause : failure;
      const provider = error instanceof ProviderError ? error : undefined;
      const detail = error instanceof Error ? error.message : 'Mailbox operation failed.';
      const explanation = (provider?.status === 404 ? step?.notFound : undefined) ?? step?.summary ?? summary;
      const id = this.store.recordMailboxError(accountId, {
        operation,
        summary: explanation,
        detail,
        status: provider?.status,
        request: provider?.request,
        reference: step?.reference,
      });
      if (id === undefined) throw new Error(detail, { cause: error });
      throw new LoggedMailboxError(detail, id);
    }
  }
  private async refreshAttachments(accountId: string) {
    const pending = this.store
      .messages(accountId)
      .filter((message) => message.attachments.length && !message.attachmentsChecked)
      .slice(-20)
      .reverse();
    for (const mail of pending) {
      const attachments = await atStep(
        {
          summary: 'Unmail couldn’t check a message’s attachments in Gmail.',
          reference: `Gmail message ${mail.id}`,
        },
        async () => {
          try {
            return parseGmailAttachments(await this.gmail.message(accountId, mail.id));
          } catch (error) {
            if (error instanceof ProviderError && error.status === 404) return mail.attachments;
            throw error;
          }
        },
      );
      this.store.saveMessageAttachments(accountId, mail.id, attachments);
    }
  }
  private async recentMessages(accountId: string, count: number, pageToken?: string) {
    const query = new URLSearchParams({
      maxResults: String(count),
      q: '-in:spam -in:trash -in:drafts',
      ...(pageToken ? { pageToken } : {}),
    });
    const result = await atStep({ summary: 'Unmail couldn’t list recent messages in Gmail.' }, () =>
      this.gmail.call<{ messages?: { id: string }[]; nextPageToken?: string }>(
        accountId,
        `messages?${query}`,
      ),
    );
    return {
      ids: (result.messages || []).map(({ id }) => id),
      nextPageToken: result.nextPageToken || undefined,
    };
  }
  private async unclassifiedMessagePage(accountId: string, cursor?: string) {
    let [pageToken, offset] = cursor ? importCursor.parse(JSON.parse(cursor)) : [null, 0];
    const ids: string[] = [];
    do {
      const page = await this.recentMessages(accountId, gmailPageSize, pageToken ?? undefined);
      for (let index = offset; index < page.ids.length; index++) {
        const id = page.ids[index];
        if (this.isImported(accountId, id)) continue;
        if (ids.length === importPageSize) return { ids, nextPageToken: JSON.stringify([pageToken, index]) };
        ids.push(id);
      }
      pageToken = page.nextPageToken ?? null;
      offset = 0;
    } while (pageToken);
    return { ids };
  }
  async importCandidates(accountId: string, pageToken?: string): Promise<MailImportListing> {
    if (this.store.account(accountId)?.demo) throw new Error('Select a connected Gmail account.');
    return this.trackFailure(
      accountId,
      'Browse mail to import',
      'Unmail couldn’t load recent mail.',
      async () => {
        const { ids, nextPageToken } = await this.unclassifiedMessagePage(accountId, pageToken);
        const messages = await Promise.all(
          ids.map((id) =>
            atStep(
              {
                summary: 'Unmail couldn’t load a message’s details from Gmail.',
                reference: `Gmail message ${id}`,
              },
              () => this.gmail.messageMetadata(accountId, id),
            ),
          ),
        );
        return { messages, nextPageToken };
      },
    );
  }
  importProgress(accountId: string) {
    return this.imports.get(accountId) ?? null;
  }
  clearImportProgress(accountId: string) {
    this.imports.delete(accountId);
  }
  startImport(accountId: string, ids: string[]): MailImportProgress {
    const account = this.store.account(accountId);
    if (!account || account.demo) throw new Error('Select a connected Gmail account.');
    if (this.isBusy(accountId)) throw new Error('A sync is already running for this account.');

    const uniqueIds = [...new Set(ids)];
    let progress = { total: uniqueIds.length, processed: 0, imported: 0 };
    const running = { ...progress, status: 'running' } as const;
    this.imports.set(accountId, running);
    void this.runImport(
      accountId,
      async () => uniqueIds,
      (imported) => {
        progress = { ...progress, processed: progress.processed + 1, imported };
        this.imports.set(accountId, { ...progress, status: 'running' });
      },
    ).then(
      () => this.imports.set(accountId, { ...progress, status: 'completed' }),
      (error: unknown) =>
        this.imports.set(accountId, {
          ...progress,
          status: 'failed',
          error: error instanceof Error ? error.message : 'Import failed.',
        }),
    );
    return running;
  }
  async backfill(accountId: string, count: number) {
    return this.runImport(accountId, async () => {
      const ids: string[] = [];
      let pageToken: string | undefined;
      do {
        const page = await this.recentMessages(accountId, 100, pageToken);
        ids.push(...page.ids.filter((id) => !this.isImported(accountId, id)).slice(0, count - ids.length));
        pageToken = page.nextPageToken;
      } while (pageToken && ids.length < count);
      return ids;
    });
  }
  private async runImport(
    accountId: string,
    getIds: () => Promise<string[]>,
    onProcessed?: (imported: number) => void,
  ) {
    return this.withLock(accountId, async () => {
      const account = this.store.account(accountId);
      if (!account || account.demo) throw new Error('Select a connected Gmail account.');
      return this.trackFailure(accountId, 'Import mail', 'Unmail couldn’t import recent mail.', async () => {
        await atStep({ summary: 'Unmail is missing settings needed to import mail.' }, () =>
          requireCredentials('google', 'openrouter'),
        );
        await this.flushLabels(accountId);
        const profile = await atStep({ summary: 'Unmail couldn’t load your Gmail profile.' }, () =>
          this.gmail.call<{ historyId: string }>(accountId, 'profile'),
        );
        const ids = await getIds();
        let imported = 0;
        for (const id of ids.toReversed()) {
          if (await this.process(accountId, id)) imported++;
          onProcessed?.(imported);
        }
        await this.refreshAttachments(accountId);
        this.store.saveAccount(
          {
            ...(this.store.account(accountId) || account),
            lastSync: new Date().toISOString(),
            syncError: undefined,
            syncErrorId: undefined,
          },
          undefined,
          profile.historyId,
        );
        return { imported };
      });
    });
  }
  async sync(accountId: string) {
    return this.withLock(accountId, async () => {
      const account = this.store.account(accountId);
      if (!account || account.demo) throw new Error('Select a connected Gmail account.');
      return this.trackFailure(accountId, 'Sync mailbox', 'Unmail couldn’t sync your mailbox.', async () => {
        await atStep({ summary: 'Unmail is missing settings needed to sync mail.' }, () =>
          requireCredentials('google', 'openrouter'),
        );
        await this.flushLabels(accountId);
        const start = this.store.historyId(accountId);
        if (!start)
          throw new MailboxStepError(
            { summary: 'Import recent mail before syncing this mailbox.' },
            new Error('No Gmail history cursor is saved for this mailbox.'),
          );
        let pageToken = '';
        let historyId = start;
        const ids = new Set<string>();
        do {
          const params = new URLSearchParams({
            startHistoryId: start,
            historyTypes: 'messageAdded',
            ...(pageToken ? { pageToken } : {}),
          });
          const data = await atStep(
            {
              summary: 'Unmail couldn’t check Gmail for new messages.',
              notFound: 'Gmail sync history expired. Import recent mail to resume syncing.',
              reference: `Gmail history ID ${start}`,
            },
            () => this.gmail.call<GmailHistory>(accountId, `history?${params}`),
          );
          for (const h of data.history || []) for (const m of h.messagesAdded || []) ids.add(m.message.id);
          historyId = data.historyId;
          pageToken = data.nextPageToken || '';
        } while (pageToken);
        let imported = 0;
        for (const id of ids) if (await this.process(accountId, id)) imported++;
        await this.refreshAttachments(accountId);
        this.store.saveAccount(
          {
            ...(this.store.account(accountId) || account),
            lastSync: new Date().toISOString(),
            syncError: undefined,
            syncErrorId: undefined,
          },
          undefined,
          historyId,
        );
        return { imported };
      });
    });
  }
  async previewClassification(item: Case, messageId?: string): Promise<ClassificationPreview> {
    const messages = this.store.caseMessages(item);
    const index =
      messageId === undefined ? messages.length - 1 : messages.findIndex((m) => m.id === messageId);
    const mail = messages[index];
    if (!mail) throw new Error('Email not found in this case.');

    const previous = index === messages.length - 1 ? item : undefined;
    const { extraction, firstPass, usedExtractionModel } = await classifyWithJev(
      messages.slice(0, index + 1),
      previous,
    );
    const { category, status } = resolveCaseArrival(this.store, mail, extraction);
    const needsReview = status === 'uncertain';
    return {
      subject: mail.subject,
      firstPass,
      usedExtractionModel,
      suggestedCategory: extraction.category,
      confidence: extraction.confidence,
      resultingCategory: category,
      needsReview,
      wouldArchive: shouldArchive(category, needsReview),
    };
  }
  async reclassify(item: Case) {
    return this.withLock(item.accountId, () =>
      this.trackFailure(
        item.accountId,
        'Recategorize mail',
        'Unmail couldn’t recategorize this mail.',
        async () => {
          requireCredentials('google', 'openrouter');
          const messages = this.store.caseMessages(item);
          const latest = messages.at(-1);
          if (!latest) throw new Error('No messages found.');
          const extraction = await atStep(
            { summary: 'Unmail couldn’t categorize this mail.', reference: `Case ${item.id}` },
            () => classify(messages, item),
          );
          const next = ingest(this.store, latest, extraction);
          await this.flushLabels(item.accountId);
          return next;
        },
      ),
    );
  }
}
