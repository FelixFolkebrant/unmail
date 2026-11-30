import type { Case } from '../../shared/types.ts';
import { requireCredentials } from '../config.ts';
import { type Gmail, type GmailHistory, type GmailMessage, parseGmailMessage } from '../providers/gmail.ts';
import { ProviderError } from '../providers/http.ts';
import { classify } from '../providers/openrouter.ts';
import type { Store } from '../store.ts';
import { ingest } from './cases.ts';

export class SyncService {
  private locks = new Set<string>();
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
      if (item)
        await this.gmail.applyCategory(
          accountId,
          this.store.caseMessages(item),
          item.category,
          item.status === 'uncertain',
        );
      this.store.finishLabels(caseId);
    }
  }
  async process(accountId: string, id: string) {
    requireCredentials('google', 'openrouter');
    if (this.store.message(accountId, id)) return false;
    const account = this.store.account(accountId);
    if (!account) throw new Error('Account disconnected.');
    const raw = await this.gmail.message(accountId, id);
    if (raw.labelIds?.some((l) => ['DRAFT', 'TRASH', 'SPAM'].includes(l))) return false;
    const mail = parseGmailMessage(raw, accountId, account.email);
    const previous = this.store.caseForThread(accountId, mail.threadId);
    const thread = await this.gmail.call<{ messages: GmailMessage[] }>(
      accountId,
      `threads/${encodeURIComponent(mail.threadId)}?format=full`,
    );
    const context = thread.messages
      .filter((m) => !m.labelIds?.includes('DRAFT'))
      .map((m) => parseGmailMessage(m, accountId, account.email))
      .filter((m) => m.receivedAt <= mail.receivedAt)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    const extraction = await classify(context.length ? context : [mail], previous);
    ingest(this.store, mail, extraction);
    // Cache older thread context for the reader without classifying it again.
    for (const older of context)
      if (older.id !== id && !this.store.message(accountId, older.id)) this.store.saveMessage(older);
    await this.flushLabels(accountId);
    return true;
  }
  private recordFailure(accountId: string, error: unknown) {
    const account = this.store.account(accountId);
    const message = error instanceof Error ? error.message : 'Mailbox operation failed.';
    if (account) this.store.saveAccount({ ...account, syncError: message });
    return new Error(message);
  }
  async backfill(accountId: string, count: number) {
    return this.withLock(accountId, async () => {
      const account = this.store.account(accountId);
      if (!account || account.demo) throw new Error('Select a connected Gmail account.');
      try {
        requireCredentials('google', 'openrouter');
        await this.flushLabels(accountId);
        const profile = await this.gmail.call<{ historyId: string }>(accountId, 'profile');
        const ids: string[] = [];
        let pageToken = '';
        do {
          const query = new URLSearchParams({
            maxResults: '100',
            q: '-in:spam -in:trash -in:drafts',
            ...(pageToken ? { pageToken } : {}),
          });
          const result = await this.gmail.call<{ messages?: { id: string }[]; nextPageToken?: string }>(
            accountId,
            `messages?${query}`,
          );
          for (const m of result.messages || [])
            if (!this.store.message(accountId, m.id)) {
              ids.push(m.id);
              if (ids.length >= count) break;
            }
          pageToken = result.nextPageToken || '';
        } while (pageToken && ids.length < count);
        let imported = 0;
        for (const id of ids.reverse()) if (await this.process(accountId, id)) imported++;
        this.store.saveAccount(
          {
            ...(this.store.account(accountId) || account),
            lastSync: new Date().toISOString(),
            syncError: undefined,
          },
          undefined,
          profile.historyId,
        );
        return { imported };
      } catch (error) {
        throw this.recordFailure(accountId, error);
      }
    });
  }
  async sync(accountId: string) {
    return this.withLock(accountId, async () => {
      const account = this.store.account(accountId);
      if (!account || account.demo) throw new Error('Select a connected Gmail account.');
      try {
        requireCredentials('google', 'openrouter');
        await this.flushLabels(accountId);
        const start = this.store.historyId(accountId);
        if (!start) throw new Error('Run a backfill to establish a sync cursor.');
        let pageToken = '';
        let historyId = start;
        const ids = new Set<string>();
        try {
          do {
            const params = new URLSearchParams({
              startHistoryId: start,
              historyTypes: 'messageAdded',
              ...(pageToken ? { pageToken } : {}),
            });
            const data = await this.gmail.call<GmailHistory>(accountId, `history?${params}`);
            for (const h of data.history || []) for (const m of h.messagesAdded || []) ids.add(m.message.id);
            historyId = data.historyId;
            pageToken = data.nextPageToken || '';
          } while (pageToken);
        } catch (error) {
          if (error instanceof ProviderError && error.status === 404)
            throw new Error('Gmail sync history expired. Run a backfill to recover recent messages.');
          throw error;
        }
        let imported = 0;
        for (const id of ids) if (await this.process(accountId, id)) imported++;
        this.store.saveAccount(
          {
            ...(this.store.account(accountId) || account),
            lastSync: new Date().toISOString(),
            syncError: undefined,
          },
          undefined,
          historyId,
        );
        return { imported };
      } catch (error) {
        throw this.recordFailure(accountId, error);
      }
    });
  }
  async reclassify(item: Case) {
    return this.withLock(item.accountId, async () => {
      requireCredentials('google', 'openrouter');
      const messages = this.store.caseMessages(item);
      const latest = messages.at(-1);
      if (!latest) throw new Error('No messages found.');
      const extraction = await classify(messages, item);
      const next = ingest(this.store, latest, extraction);
      await this.flushLabels(item.accountId);
      return next;
    });
  }
}
