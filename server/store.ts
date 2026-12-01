import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Account, Case, Mail, MailboxError, MailboxFailure, Merge, Project } from '../shared/types.ts';
import { config } from './config.ts';

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}
export class Store {
  db: DatabaseSync;
  private key: Buffer;
  constructor(directory = config.dataDir) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
    const keyPath = join(directory, 'token.key');
    if (!existsSync(keyPath)) writeFileSync(keyPath, randomBytes(32), { mode: 0o600 });
    this.key = readFileSync(keyPath);
    this.db = new DatabaseSync(join(directory, 'unmail.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, data TEXT NOT NULL, tokens TEXT, history_id TEXT);
      CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS cases_account ON cases(account_id);
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS projects_account ON projects(account_id);
      CREATE TABLE IF NOT EXISTS contact_names (account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, email TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(account_id, email));
      CREATE TABLE IF NOT EXISTS messages (id TEXT NOT NULL, account_id TEXT NOT NULL, thread_id TEXT NOT NULL, data TEXT NOT NULL, html_body TEXT, PRIMARY KEY(account_id,id));
      CREATE INDEX IF NOT EXISTS messages_thread ON messages(account_id,thread_id);
      CREATE TABLE IF NOT EXISTS associations (account_id TEXT NOT NULL, thread_id TEXT NOT NULL, case_id TEXT NOT NULL, PRIMARY KEY(account_id,thread_id));
      CREATE TABLE IF NOT EXISTS label_jobs (case_id TEXT PRIMARY KEY, account_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS merges (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, data TEXT NOT NULL, snapshot TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS mailbox_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS mailbox_errors_account ON mailbox_errors(account_id, id);
    `);
    if (
      !this.db
        .prepare('PRAGMA table_info(messages)')
        .all()
        .some((column) => column.name === 'html_body')
    ) {
      this.db.exec('ALTER TABLE messages ADD COLUMN html_body TEXT');
    }
    this.transaction(() => {
      for (const account of this.accounts()) {
        if (!account.syncError || account.syncErrorId !== undefined) continue;
        const id = this.insertMailboxError(account.id, {
          operation: 'Previous mailbox failure',
          summary: /^Requested entity was not found\.?$/i.test(account.syncError)
            ? 'An item needed to update your mailbox couldn’t be found.'
            : 'Unmail couldn’t update your mailbox.',
          detail: account.syncError,
          attempts: 1,
        });
        this.saveAccount({ ...account, syncErrorId: id });
      }
    });
  }
  private encrypt(value: Tokens) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }
  accounts(): Account[] {
    return this.db
      .prepare('SELECT data FROM accounts')
      .all()
      .map((r) => JSON.parse(String(r.data)));
  }
  account(id: string) {
    return this.accounts().find((a) => a.id === id);
  }
  saveAccount(account: Account, tokens?: Tokens, historyId?: string) {
    this.db
      .prepare(
        `INSERT INTO accounts(id,data,tokens,history_id) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,tokens=COALESCE(excluded.tokens,accounts.tokens),history_id=COALESCE(excluded.history_id,accounts.history_id)`,
      )
      .run(account.id, JSON.stringify(account), tokens ? this.encrypt(tokens) : null, historyId || null);
  }
  tokens(id: string): Tokens {
    const row = this.db.prepare('SELECT tokens FROM accounts WHERE id=?').get(id);
    if (!row?.tokens) throw new Error('Reconnect this Gmail account.');
    const buffer = Buffer.from(String(row.tokens), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, buffer.subarray(0, 12));
    decipher.setAuthTag(buffer.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString());
  }
  historyId(id: string) {
    return this.db.prepare('SELECT history_id FROM accounts WHERE id=?').get(id)?.history_id as
      | string
      | undefined;
  }
  mailboxErrors(accountId: string): MailboxError[] {
    return this.db
      .prepare('SELECT id, data FROM mailbox_errors WHERE account_id=? ORDER BY id DESC')
      .all(accountId)
      .map((row) => ({ ...JSON.parse(String(row.data)), id: Number(row.id) }));
  }
  activeMailboxError(account: Account): MailboxError | undefined {
    if (account.syncErrorId === undefined) return undefined;
    const row = this.db
      .prepare('SELECT data FROM mailbox_errors WHERE account_id=? AND id=?')
      .get(account.id, account.syncErrorId);
    return row ? { ...JSON.parse(String(row.data)), id: account.syncErrorId } : undefined;
  }
  private insertMailboxError(accountId: string, entry: Omit<MailboxError, 'id'>) {
    const result = this.db
      .prepare('INSERT INTO mailbox_errors(account_id,data) VALUES(?,?)')
      .run(accountId, JSON.stringify(entry));
    return Number(result.lastInsertRowid);
  }
  recordMailboxError(accountId: string, failure: MailboxFailure) {
    return this.transaction(() => {
      const account = this.account(accountId);
      if (!account) return;
      const active = this.activeMailboxError(account);
      const now = new Date().toISOString();
      if (
        active?.operation === failure.operation &&
        active.summary === failure.summary &&
        active.detail === failure.detail &&
        active.status === failure.status &&
        active.request === failure.request &&
        active.reference === failure.reference
      ) {
        this.db.prepare('UPDATE mailbox_errors SET data=? WHERE id=?').run(
          JSON.stringify({
            ...failure,
            firstSeenAt: active.firstSeenAt,
            lastSeenAt: now,
            attempts: active.attempts + 1,
          }),
          active.id,
        );
        return active.id;
      }
      const id = this.insertMailboxError(accountId, {
        ...failure,
        firstSeenAt: now,
        lastSeenAt: now,
        attempts: 1,
      });
      this.saveAccount({ ...account, syncError: failure.detail, syncErrorId: id });
      return id;
    });
  }
  projects(accountId: string): Project[] {
    return this.db
      .prepare('SELECT data FROM projects WHERE account_id=? ORDER BY rowid')
      .all(accountId)
      .map((row) => JSON.parse(String(row.data)));
  }
  project(accountId: string, id: string): Project | undefined {
    const row = this.db.prepare('SELECT data FROM projects WHERE account_id=? AND id=?').get(accountId, id);
    return row ? JSON.parse(String(row.data)) : undefined;
  }
  saveProject(project: Project) {
    this.db
      .prepare('INSERT INTO projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
      .run(project.id, project.accountId, JSON.stringify(project));
  }
  contactNames(accountId: string): Record<string, string> {
    const rows = this.db.prepare('SELECT email, name FROM contact_names WHERE account_id=?').all(accountId);
    return Object.fromEntries(rows.map(({ email, name }) => [String(email), String(name)]));
  }
  saveContactName(accountId: string, emails: string[], name: string) {
    const upsert = this.db.prepare(
      'INSERT INTO contact_names(account_id,email,name) VALUES(?,?,?) ON CONFLICT(account_id,email) DO UPDATE SET name=excluded.name',
    );
    this.transaction(() => {
      for (const email of emails) upsert.run(accountId, email, name);
    });
  }
  cases(accountId: string): Case[] {
    return this.db
      .prepare('SELECT data FROM cases WHERE account_id=?')
      .all(accountId)
      .map((r) => JSON.parse(String(r.data)));
  }
  case(id: string): Case | undefined {
    const r = this.db.prepare('SELECT data FROM cases WHERE id=?').get(id);
    return r ? JSON.parse(String(r.data)) : undefined;
  }
  saveCase(item: Case) {
    this.db
      .prepare(
        'INSERT INTO cases(id,account_id,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
      )
      .run(item.id, item.accountId, JSON.stringify(item));
  }
  messages(accountId: string): Mail[] {
    return this.db
      .prepare("SELECT data FROM messages WHERE account_id=? ORDER BY json_extract(data,'$.receivedAt')")
      .all(accountId)
      .map((r) => JSON.parse(String(r.data)));
  }
  message(accountId: string, id: string): Mail | undefined {
    const r = this.db.prepare('SELECT data FROM messages WHERE account_id=? AND id=?').get(accountId, id);
    return r ? JSON.parse(String(r.data)) : undefined;
  }
  messageHtml(accountId: string, id: string) {
    const row = this.db
      .prepare('SELECT html_body FROM messages WHERE account_id=? AND id=?')
      .get(accountId, id);
    return typeof row?.html_body === 'string' ? row.html_body : null;
  }
  saveMessageHtml(accountId: string, id: string, html: string) {
    this.db.prepare('UPDATE messages SET html_body=? WHERE account_id=? AND id=?').run(html, accountId, id);
  }
  saveMessageAttachments(accountId: string, id: string, attachments: Mail['attachments']) {
    this.db
      .prepare(
        "UPDATE messages SET data=json_set(data,'$.attachments',json(?),'$.attachmentsChecked',json('true')) WHERE account_id=? AND id=?",
      )
      .run(JSON.stringify(attachments), accountId, id);
  }
  saveMessage({ htmlBody, ...mail }: Mail & { htmlBody?: string }) {
    this.db
      .prepare(
        `INSERT INTO messages(id,account_id,thread_id,data,html_body) VALUES(?,?,?,?,?)
         ON CONFLICT(account_id,id) DO UPDATE SET data=excluded.data,html_body=COALESCE(excluded.html_body,messages.html_body)`,
      )
      .run(mail.id, mail.accountId, mail.threadId, JSON.stringify(mail), htmlBody ?? null);
  }
  associations(accountId: string): { threadId: string; caseId: string }[] {
    return this.db
      .prepare('SELECT thread_id,case_id FROM associations WHERE account_id=?')
      .all(accountId)
      .map((r) => ({ threadId: String(r.thread_id), caseId: String(r.case_id) }));
  }
  associate(accountId: string, threadId: string, caseId: string) {
    this.db
      .prepare(
        'INSERT INTO associations VALUES(?,?,?) ON CONFLICT(account_id,thread_id) DO UPDATE SET case_id=excluded.case_id',
      )
      .run(accountId, threadId, caseId);
  }
  caseForThread(accountId: string, threadId: string) {
    const row = this.db
      .prepare('SELECT case_id FROM associations WHERE account_id=? AND thread_id=?')
      .get(accountId, threadId);
    return row ? this.case(String(row.case_id)) : undefined;
  }
  caseMessages(item: Case) {
    const threads = new Set(
      this.associations(item.accountId)
        .filter((a) => a.caseId === item.id)
        .map((a) => a.threadId),
    );
    return this.messages(item.accountId).filter((m) => threads.has(m.threadId));
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  queueLabels(item: Case) {
    this.db.prepare('INSERT OR REPLACE INTO label_jobs VALUES(?,?)').run(item.id, item.accountId);
  }
  labelJobs(accountId: string) {
    return this.db
      .prepare('SELECT case_id FROM label_jobs WHERE account_id=?')
      .all(accountId)
      .map((r) => String(r.case_id));
  }
  finishLabels(caseId: string) {
    this.db.prepare('DELETE FROM label_jobs WHERE case_id=?').run(caseId);
  }
  mergeSnapshot(id: string): { source: Case; target: Case } {
    const row = this.db.prepare('SELECT snapshot FROM merges WHERE id=?').get(id);
    if (!row) throw new Error('Merge not found.');
    return JSON.parse(String(row.snapshot));
  }
  merges(accountId: string): Merge[] {
    return this.db
      .prepare('SELECT data FROM merges WHERE account_id=? ORDER BY rowid DESC')
      .all(accountId)
      .map((r) => JSON.parse(String(r.data)));
  }
  merge(target: Case, source: Case): Merge {
    if (target.accountId !== source.accountId || target.id === source.id)
      throw new Error('Choose a different case in this account.');
    const merge: Merge = {
      id: randomUUID(),
      targetId: target.id,
      sourceTitle: source.title,
      createdAt: new Date().toISOString(),
      undone: false,
    };
    const sourceThreads = this.associations(source.accountId).filter((a) => a.caseId === source.id);
    this.transaction(() => {
      this.db
        .prepare('INSERT INTO merges VALUES(?,?,?,?)')
        .run(
          merge.id,
          target.accountId,
          JSON.stringify(merge),
          JSON.stringify({ target, source, sourceThreads }),
        );
      this.saveCase({
        ...target,
        identifiers: [...target.identifiers, ...source.identifiers],
        entities: [...new Set([...target.entities, ...source.entities])],
        topics: [...new Set([...target.topics, ...source.topics])],
        notes: [...target.notes, ...source.notes],
        documents: [...target.documents, ...source.documents],
        updatedAt: [target.updatedAt, source.updatedAt].sort()[1],
      });
      for (const a of sourceThreads) this.associate(source.accountId, a.threadId, target.id);
      this.queueLabels(target);
      this.finishLabels(source.id);
      this.db.prepare('DELETE FROM cases WHERE id=?').run(source.id);
    });
    return merge;
  }
  undoMerge(id: string) {
    const row = this.db.prepare('SELECT * FROM merges WHERE id=?').get(id);
    if (!row) throw new Error('Merge not found.');
    const merge: Merge = JSON.parse(String(row.data));
    if (merge.undone) throw new Error('This merge has already been undone.');
    // Require newest-first undo so nested merges retain valid associations.
    const later = this.merges(String(row.account_id)).filter((m) => !m.undone)[0]?.id !== id;
    if (later) throw new Error('Undo the most recent merge first.');
    const snapshot: { target: Case; source: Case; sourceThreads: { threadId: string }[] } = JSON.parse(
      String(row.snapshot),
    );
    this.transaction(() => {
      const target = this.case(merge.targetId);
      if (!target) throw new Error('The merged case is unavailable.');
      const sourceNoteIds = new Set(snapshot.source.notes.map((n) => n.id));
      const sourceDocIds = new Set(snapshot.source.documents.map((d) => d.id));
      this.saveCase({
        ...target,
        notes: target.notes.filter((n) => !sourceNoteIds.has(n.id)),
        documents: target.documents.filter((d) => !sourceDocIds.has(d.id)),
        identifiers: target.identifiers.filter(
          (i) =>
            !snapshot.source.identifiers.some((s) => JSON.stringify(s) === JSON.stringify(i)) ||
            snapshot.target.identifiers.some((s) => JSON.stringify(s) === JSON.stringify(i)),
        ),
        entities: target.entities.filter(
          (e) => !snapshot.source.entities.includes(e) || snapshot.target.entities.includes(e),
        ),
        topics: target.topics.filter(
          (t) => !snapshot.source.topics.includes(t) || snapshot.target.topics.includes(t),
        ),
      });
      this.saveCase(snapshot.source);
      for (const a of snapshot.sourceThreads)
        this.associate(snapshot.source.accountId, a.threadId, snapshot.source.id);
      this.queueLabels(target);
      this.queueLabels(snapshot.source);
      this.db
        .prepare('UPDATE merges SET data=? WHERE id=?')
        .run(JSON.stringify({ ...merge, undone: true }), id);
    });
    return merge;
  }
  removeAccount(id: string) {
    this.transaction(() => {
      for (const table of ['accounts', 'cases', 'messages', 'associations', 'merges', 'label_jobs'])
        this.db.prepare(`DELETE FROM ${table} WHERE ${table === 'accounts' ? 'id' : 'account_id'}=?`).run(id);
    });
  }
  resetMailbox(id: string) {
    const account = this.account(id);
    if (!account) throw new Error('Account not found.');
    this.transaction(() => {
      for (const table of ['cases', 'messages', 'associations', 'merges', 'label_jobs'])
        this.db.prepare(`DELETE FROM ${table} WHERE account_id=?`).run(id);
      const { lastSync: _lastSync, syncError: _syncError, syncErrorId: _syncErrorId, ...next } = account;
      this.db.prepare('UPDATE accounts SET data=?,history_id=NULL WHERE id=?').run(JSON.stringify(next), id);
    });
  }
  close() {
    this.db.close();
  }
}
