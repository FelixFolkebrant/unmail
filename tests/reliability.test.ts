import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import { Gmail, type GmailMessage, parseGmailMessage } from '../server/providers/gmail.ts';
import { classify, writeDraft } from '../server/providers/openrouter.ts';
import { seedDemo } from '../server/seed.ts';
import { SyncService } from '../server/services/sync.ts';
import { Store } from '../server/store.ts';
import type { Mail, MailImportListing, MailImportPreview, MailImportProgress } from '../shared/types.ts';

function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-reliability-'));
  const store = new Store(directory);
  seedDemo(store);
  const credentials = {
    googleId: config.googleId,
    googleSecret: config.googleSecret,
    openrouterKey: config.openrouterKey,
    development: config.development,
  };
  Object.assign(config, {
    googleId: 'test-client',
    googleSecret: 'test-secret',
    openrouterKey: 'test-key',
    development: true,
  });
  const account = { id: 'live', name: 'Live', email: 'live@example.com', demo: false, connected: true };
  const tokens = { access_token: 'access', refresh_token: 'refresh', expires_at: Date.now() + 3600_000 };
  store.saveAccount(account, tokens, 'old-cursor');
  const gmail = new Gmail(store);
  const sync = new SyncService(store, gmail);
  t.after(() => {
    Object.assign(config, credentials);
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return { directory, store, gmail, sync, account, tokens };
}

const raw: GmailMessage = {
  id: 'incoming',
  threadId: 'thread',
  snippet: 'Newsletter',
  internalDate: '1795000000000',
  labelIds: ['INBOX'],
  payload: {
    mimeType: 'text/plain',
    headers: [
      { name: 'From', value: 'News <news@example.com>' },
      { name: 'Subject', value: 'Newsletter' },
    ],
    body: { data: Buffer.from('Newsletter').toString('base64url') },
  },
};

function mailbox(t: TestContext, gmail: Gmail) {
  const calls: string[] = [];
  t.mock.method(gmail, 'call', async (_account: string, path: string) => {
    calls.push(path);
    if (path === 'profile') return { historyId: 'new-cursor' };
    if (path.startsWith('messages?')) return { messages: [{ id: raw.id }] };
    if (path.startsWith('history?'))
      return { historyId: 'new-cursor', history: [{ messagesAdded: [{ message: raw }] }] };
    if (path.startsWith('threads/')) return { messages: [raw] };
    if (path.startsWith('messages/')) return raw;
    throw new Error(`Unexpected Gmail request: ${path}`);
  });
  t.mock.method(gmail, 'applyCategory', async () => {});
  return calls;
}

test('missing credentials stop sync/backfill before provider calls, ingestion or label writes', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const calls = mailbox(t, gmail);
  const label = { ...store.case('payment')!, id: 'pending', accountId: 'live' };
  store.saveCase(label);
  store.queueLabels(label);
  for (const key of ['openrouterKey', 'googleId', 'googleSecret'] as const) {
    const old = config[key];
    config[key] = '   ';
    const missing = key === 'openrouterKey' ? /OPENROUTER_API_KEY/ : /GOOGLE_CLIENT/;
    await assert.rejects(sync.backfill('live', 1), missing);
    await assert.rejects(sync.sync('live'), missing);
    await assert.rejects(sync.process('live', raw.id), missing);
    await assert.rejects(sync.reclassify(label), missing);
    config[key] = old;
    assert.deepEqual(calls, []);
    assert.deepEqual(store.messages('live'), []);
    assert.deepEqual(store.labelJobs('live'), ['pending']);
    assert.equal(store.historyId('live'), 'old-cursor');
    assert.equal(store.account('live')?.lastSync, undefined);
    assert.match(store.account('live')?.syncError || '', missing);
  }
});

test('classification errors leave no fallback records and preserve the cursor for a successful retry', async (t) => {
  const { store, gmail, sync } = fixture(t);
  mailbox(t, gmail);
  let failing = true;
  const provider = t.mock.method(globalThis, 'fetch', async () => {
    if (failing) return Response.json({ error: { message: 'Classifier unavailable' } }, { status: 503 });
    return Response.json({
      answers: {
        category: { choice: 'unimportant', confidence: 0.99, probabilities: { unimportant: 0.99 } },
        reply: { noul: 0.01 },
        action: { noul: 0.01 },
        information: { noul: 0.01 },
      },
    });
  });
  for (const action of [() => sync.backfill('live', 1), () => sync.sync('live')]) {
    await assert.rejects(action(), /Classifier unavailable/);
    assert.deepEqual(store.messages('live'), []);
    assert.deepEqual(store.cases('live'), []);
    assert.deepEqual(store.associations('live'), []);
    assert.deepEqual(store.labelJobs('live'), []);
    assert.equal(store.historyId('live'), 'old-cursor');
    assert.equal(store.account('live')?.lastSync, undefined);
  }
  failing = false;
  assert.deepEqual(await sync.sync('live'), { imported: 1 });
  assert.equal(store.messages('live').length, 1);
  assert.equal(store.cases('live')[0]?.category, 'unimportant');
  assert.equal(store.historyId('live'), 'new-cursor');
  assert.equal(store.account('live')?.syncError, undefined);
  assert.ok(store.account('live')?.lastSync);
  assert.equal(provider.mock.callCount(), 3);
});

test('writing, classification and Gmail calls reject missing credentials without making requests', async (t) => {
  const { store, gmail } = fixture(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected provider request');
  });
  config.openrouterKey = '';
  await assert.rejects(
    writeDraft(store.caseMessages(store.case('sarah')!), '', 'Shorten'),
    /OPENROUTER_API_KEY/,
  );
  await assert.rejects(classify(store.messages('demo')), /OPENROUTER_API_KEY/);
  config.googleSecret = '';
  await assert.rejects(gmail.call('live', 'profile'), /GOOGLE_CLIENT_SECRET/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

async function api(t: TestContext, store: Store, gmail: Gmail, sync: SyncService) {
  const server = createApp(store, gmail, sync).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}/api`;
}

const post = (body = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

test('import pages fill with unclassified mail and previewing an email leaves it unclassified', async (t) => {
  const { store, gmail, sync, account } = fixture(t);
  const base = await api(t, store, gmail, sync);
  const url = `${base}/accounts/live/import-candidates`;
  const html = '<p>Original newsletter</p>';
  const attachmentText = 'Attachment content';
  const messages = Array.from(
    { length: 28 },
    (_, index): GmailMessage => ({
      ...raw,
      id: `candidate-${index}`,
      payload: {
        ...raw.payload,
        mimeType: 'multipart/mixed',
        parts: [
          { mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } },
          {
            mimeType: 'text/plain',
            filename: 'details.txt',
            body: { data: Buffer.from(attachmentText).toString('base64url') },
          },
        ],
      },
    }),
  );
  const markClassified = (message: GmailMessage) =>
    store.saveMessage(parseGmailMessage(message, account.id, account.email));
  markClassified(messages[0]);
  markClassified(messages[2]);
  t.mock.method(gmail, 'call', async (_account: string, path: string) => {
    if (path.startsWith('messages?')) {
      const cursor = new URLSearchParams(path.slice('messages?'.length)).get('pageToken');
      if (cursor === 'older') return { messages: messages.slice(18) };
      if (cursor === 'mixed') return { messages: messages.slice(1, 18), nextPageToken: 'older' };
      return { messages: messages.slice(0, 1), nextPageToken: 'mixed' };
    }
    const message = messages.find(({ id }) => path.startsWith(`messages/${id}?`));
    if (message) return message;
    throw new Error(`Unexpected Gmail request: ${path}`);
  });
  const first: MailImportListing = await (await fetch(url)).json();
  const unclassified = messages.filter((_, index) => index !== 0 && index !== 2);
  assert.deepEqual(
    first.messages.map(({ id }) => id),
    unclassified.slice(0, 25).map(({ id }) => id),
  );
  assert.ok(first.nextPageToken);
  const second: MailImportListing = await (
    await fetch(`${url}?${new URLSearchParams({ pageToken: first.nextPageToken })}`)
  ).json();
  assert.deepEqual(
    second.messages.map(({ id }) => id),
    [messages[27].id],
  );
  assert.equal(second.nextPageToken, undefined);
  unclassified.slice(0, 25).forEach(markClassified);
  const reopened: MailImportListing = await (await fetch(url)).json();
  assert.deepEqual(reopened, second);

  const previewUrl = `${url}/${messages[27].id}`;
  const preview: MailImportPreview = await (await fetch(previewUrl)).json();
  assert.equal(preview.message.id, messages[27].id);
  assert.equal(preview.html, html);
  const [file] = preview.message.attachments;
  assert.equal(file.name, 'details.txt');
  const download = await fetch(`${previewUrl}/attachments/${file.id}`);
  assert.equal(await download.text(), attachmentText);
  assert.equal(store.message(account.id, messages[27].id), undefined);
  assert.deepEqual(await (await fetch(url)).json(), second);
});

test('selected import reports progress, skips unselected mail, and preserves completed work on failure', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const base = await api(t, store, gmail, sync);
  const url = `${base}/accounts/live/import`;
  const getProgress = async (): Promise<MailImportProgress> => (await fetch(url)).json();
  const context = { ...raw, id: 'context', internalDate: '1794000000000' };
  const newer = { ...raw, id: 'newer', internalDate: '1796000000000' };
  let release = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fail = true;
  t.mock.method(gmail, 'call', async (_account: string, path: string) => {
    if (path === 'profile') return { historyId: 'new-cursor' };
    if (path.startsWith('messages?')) {
      return path.includes('pageToken=older')
        ? { messages: [context] }
        : { messages: [newer, raw], nextPageToken: 'older' };
    }
    if (path.startsWith('threads/')) return { messages: [context, raw, newer] };
    const message = [context, raw, newer].find(({ id }) => path.startsWith(`messages/${id}?`));
    if (message === newer && path.endsWith('format=full') && fail) {
      await hold;
      throw new Error('Gmail is temporarily unavailable.');
    }
    if (message) return message;
    throw new Error(`Unexpected Gmail request: ${path}`);
  });
  const labelCalls: string[][] = [];
  t.mock.method(gmail, 'applyCategory', async (_account: string, messages: Mail[]) => {
    labelCalls.push(messages.map(({ id }) => id));
  });
  const request = globalThis.fetch;
  let classifications = 0;
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    if (input.startsWith(base)) return request(input, init);
    classifications++;
    return Response.json({
      answers: {
        category: { choice: 'unimportant', confidence: 0.99, probabilities: { unimportant: 0.99 } },
        reply: { noul: 0 },
        action: { noul: 0 },
        information: { noul: 0 },
      },
    });
  });
  const waitForProgress = async (matches: (progress: MailImportProgress) => boolean) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const progress = await getProgress();
      if (matches(progress)) return progress;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.fail('Import did not reach the expected progress.');
  };

  const listing = await (await fetch(`${url}-candidates`)).json();
  assert.equal(listing.nextPageToken, undefined);
  assert.deepEqual(listing.messages[1], {
    id: raw.id,
    from: 'News',
    fromEmail: 'news@example.com',
    subject: 'Newsletter',
    receivedAt: new Date(Number(raw.internalDate)).toISOString(),
  });
  assert.equal(classifications, 0);

  const response = await fetch(url, post({ messageIds: [newer.id, raw.id, raw.id] }));
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { status: 'running', total: 2, processed: 0, imported: 0 });
  try {
    assert.deepEqual(await waitForProgress(({ processed }) => processed === 1), {
      status: 'running',
      total: 2,
      processed: 1,
      imported: 1,
    });
    assert.equal(await (await fetch(`${base}/accounts/demo/import`)).json(), null);
    assert.equal((await fetch(url, post({ messageIds: [context.id] }))).status, 400);
    assert.equal((await fetch(`${base}/accounts/live/reset`, post())).status, 400);
    assert.equal(store.message('live', context.id)?.contextOnly, true);
    const older: MailImportListing = await (await fetch(`${url}-candidates`)).json();
    assert.deepEqual(
      older.messages.map(({ id }: { id: string }) => id),
      [newer.id, context.id],
    );
  } finally {
    release();
  }
  assert.deepEqual(await waitForProgress(({ status }) => status === 'failed'), {
    status: 'failed',
    total: 2,
    processed: 1,
    imported: 1,
    error: 'Gmail is temporarily unavailable.',
  });
  assert.equal(store.historyId('live'), 'old-cursor');
  assert.equal(store.mailboxErrors('live')[0]?.operation, 'Import mail');

  fail = false;
  assert.equal((await fetch(url, post({ messageIds: [newer.id, raw.id] }))).status, 202);
  assert.deepEqual(await waitForProgress(({ status }) => status === 'completed'), {
    status: 'completed',
    total: 2,
    processed: 2,
    imported: 1,
  });
  assert.equal(classifications, 2);
  assert.deepEqual(labelCalls, [[raw.id], [raw.id, newer.id]]);
  assert.equal(store.historyId('live'), 'new-cursor');
});

test('classification preview uses the selected email and preserves the case, mailbox, and Gmail queue', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const base = await api(t, store, gmail, sync);
  const item = { ...store.case('payment')!, id: 'preview', accountId: 'live', manualCategory: true };
  const sample = store.messages('demo')[0];
  const older = {
    ...sample,
    id: 'older',
    subject: 'Older email',
    receivedAt: '2020-01-01T10:00:00Z',
    accountId: item.accountId,
    threadId: raw.threadId,
  };
  const latest = { ...older, id: 'latest', subject: 'Latest email', receivedAt: item.updatedAt };
  store.saveCase(item);
  store.saveMessage(older);
  store.saveMessage(latest);
  store.associate(item.accountId, raw.threadId, item.id);
  store.queueLabels(item);

  const request = globalThis.fetch;
  const subjects: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith(base)) return request(url, init);
    assert.equal(url, 'https://openrouter.ai/api/alpha/decisions');
    subjects.push(JSON.parse(String(init?.body)).state.email[0].subject);
    return Response.json({
      answers: {
        category: { choice: 'unimportant', confidence: 0.99, probabilities: { unimportant: 0.99 } },
        reply: { noul: 0.01 },
        action: { noul: 0.02 },
        information: { noul: 0.03 },
      },
    });
  });

  const url = `${base}/cases/${item.id}/classification-preview`;
  const olderResult = await fetch(url, post({ messageId: older.id }));
  assert.equal(olderResult.status, 200);
  assert.deepEqual(await olderResult.json(), {
    subject: older.subject,
    firstPass: {
      category: 'unimportant',
      categoryProbability: 0.99,
      categoryScores: { unimportant: 0.99 },
      reply: 0.01,
      action: 0.02,
      information: 0.03,
    },
    usedExtractionModel: false,
    suggestedCategory: 'unimportant',
    confidence: 0.99,
    resultingCategory: item.category,
    needsReview: false,
    wouldArchive: false,
  });
  const result = await (await fetch(url, post())).json();
  assert.equal(result.subject, latest.subject);
  assert.equal(result.resultingCategory, item.category);
  assert.equal(result.wouldArchive, false);

  const automatic = { ...item, manualCategory: false };
  store.saveCase(automatic);
  const archive = await (await fetch(url, post())).json();
  assert.equal(archive.resultingCategory, 'unimportant');
  assert.equal(archive.wouldArchive, true);
  assert.equal((await fetch(url, post({ messageId: sample.id }))).status, 400);
  assert.deepEqual(subjects, [older.subject, latest.subject, latest.subject]);
  assert.deepEqual(store.case(item.id), automatic);
  assert.deepEqual(store.caseMessages(item), [older, latest]);
  assert.deepEqual(store.labelJobs('live'), [item.id]);
  assert.equal(store.historyId('live'), 'old-cursor');
  assert.deepEqual(store.mailboxErrors('live'), []);
});

test('the mailbox error log records the failed Gmail request and keeps it after sync recovers', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const base = await api(t, store, gmail, sync);
  const request = globalThis.fetch;
  let messageMissing = true;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (!url.startsWith('https://gmail.googleapis.com/')) return request(url, init);
    const path = new URL(url).pathname;
    if (path.endsWith('/history')) {
      return Response.json({
        historyId: 'new-cursor',
        history: messageMissing ? [{ messagesAdded: [{ message: raw }] }] : [],
      });
    }
    assert.ok(path.endsWith(`/messages/${raw.id}`));
    return Response.json({ error: { message: 'Requested entity was not found.' } }, { status: 404 });
  });

  const runSync = () => fetch(`${base}/accounts/live/sync`, post());
  const bootstrap = () => fetch(`${base}/bootstrap?accountId=live`).then((response) => response.json());
  const errors = (account = 'live') =>
    fetch(`${base}/accounts/${account}/errors`).then((response) => response.json());
  const failed = await runSync();
  assert.equal(failed.status, 400);
  const { mailboxErrorId } = await failed.json();
  assert.equal((await runSync()).status, 400);
  const active = (await bootstrap()).mailboxError;
  assert.equal(active.id, mailboxErrorId);
  assert.equal(active.summary, 'Gmail couldn’t find a message Unmail tried to import.');
  assert.equal(active.attempts, 2);
  assert.equal(store.historyId('live'), 'old-cursor');
  const log = await errors();
  assert.equal(log.length, 1);
  assert.deepEqual(log[0], {
    ...active,
    firstSeenAt: log[0].firstSeenAt,
    operation: 'Sync mailbox',
    detail: 'Requested entity was not found.',
    status: 404,
    request: `GET https://gmail.googleapis.com/gmail/v1/users/me/messages/${raw.id}`,
    reference: `Gmail message ${raw.id}`,
  });
  assert.ok(log[0].firstSeenAt && log[0].lastSeenAt);
  assert.deepEqual(await errors('demo'), []);

  messageMissing = false;
  assert.equal((await runSync()).status, 200);
  assert.equal((await bootstrap()).mailboxError, undefined);
  assert.deepEqual(await errors(), log);
});

test('an existing sync warning is logged once with only the details previously saved', (t) => {
  const { directory, store, account } = fixture(t);
  store.saveAccount({ ...account, syncError: 'Requested entity was not found.' });
  const reopened = new Store(directory);
  t.after(() => reopened.close());
  const [entry, ...other] = reopened.mailboxErrors(account.id);
  assert.equal(entry.detail, 'Requested entity was not found.');
  assert.equal(entry.firstSeenAt, undefined);
  assert.equal(entry.status, undefined);
  assert.deepEqual(other, []);
  const reloaded = new Store(directory);
  t.after(() => reloaded.close());
  assert.deepEqual(reloaded.mailboxErrors(account.id), [entry]);
  assert.deepEqual(reloaded.activeMailboxError(reloaded.account(account.id)!), entry);
});

test('missing keys produce HTTP errors for import, sync, demo AI and Gmail connection', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const base = await api(t, store, gmail, sync);
  const calls = mailbox(t, gmail);
  config.openrouterKey = '';
  for (const path of ['accounts/live/backfill', 'accounts/live/sync', 'cases/sarah/ai']) {
    const response = await fetch(`${base}/${path}`, post({ count: 1, instruction: 'Shorten this' }));
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /OPENROUTER_API_KEY/);
  }
  assert.deepEqual(calls, []);
  config.googleId = '';
  const auth = await fetch(`${base}/auth/google`, { redirect: 'manual' });
  assert.equal(auth.status, 400);
  assert.match((await auth.json()).error, /GOOGLE_CLIENT_ID/);
});

test('opening a legacy message retrieves its attachment-backed HTML once without altering cached mail', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const legacy = { ...store.messages('demo')[0], id: raw.id, accountId: 'live', threadId: raw.threadId };
  store.saveMessage(legacy);
  const html = '<p>Gmail original</p>';
  const calls = t.mock.method(gmail, 'call', async (_account: string, path: string) => {
    if (path.endsWith('?format=full')) {
      return { ...raw, payload: { mimeType: 'text/html', body: { attachmentId: 'html-part' } } };
    }
    assert.equal(path, `messages/${raw.id}/attachments/html-part`);
    return { data: Buffer.from(html).toString('base64url') };
  });
  const base = await api(t, store, gmail, sync);
  const url = `${base}/accounts/live/messages/${raw.id}/html`;
  assert.deepEqual(await (await fetch(url)).json(), { html });
  store.saveMessage({ ...legacy, labels: ['updated'] });
  assert.deepEqual(await (await fetch(url)).json(), { html });
  assert.equal(calls.mock.callCount(), 2);
  const bootstrap = await (await fetch(`${base}/bootstrap?accountId=live`)).json();
  assert.deepEqual(bootstrap.messages, [{ ...legacy, labels: ['updated'] }]);
});

test('sync refreshes cached attachment lists once and preserves real file links', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const legacy = {
    ...store.messages('demo')[0],
    id: raw.id,
    accountId: 'live',
    threadId: raw.threadId,
    attachments: [
      { id: `${raw.id}-0`, name: 'noname', mimeType: 'image/png', size: 20, gmailAttachmentId: 'footer' },
      { id: `${raw.id}-1`, name: 'notes.txt', mimeType: 'text/plain', size: 5 },
    ],
  };
  const htmlBody = '<p>Cached original</p>';
  store.saveMessage({ ...legacy, htmlBody });
  const calls = t.mock.method(gmail, 'call', async (_account: string, path: string) => {
    if (path.startsWith('history?')) return { historyId: 'new-cursor' };
    assert.equal(path, `messages/${raw.id}?format=full`);
    return {
      ...raw,
      payload: {
        mimeType: 'multipart/mixed',
        parts: [
          {
            filename: 'noname',
            mimeType: 'image/png',
            headers: [{ name: 'Content-Disposition', value: 'inline' }],
            body: { attachmentId: 'footer', size: 20 },
          },
          {
            filename: 'notes.txt',
            mimeType: 'text/plain',
            headers: [{ name: 'Content-Disposition', value: 'attachment' }],
            body: { data: Buffer.from('Hello').toString('base64url'), size: 5 },
          },
        ],
      },
    };
  });
  assert.deepEqual(await sync.sync('live'), { imported: 0 });
  assert.deepEqual(await sync.sync('live'), { imported: 0 });
  assert.deepEqual(store.message('live', raw.id), {
    ...legacy,
    attachments: [legacy.attachments[1]],
    attachmentsChecked: true,
  });
  assert.equal(store.messageHtml('live', raw.id), htmlBody);
  assert.equal(calls.mock.calls.filter(({ arguments: [, path] }) => path.endsWith('?format=full')).length, 1);

  const base = await api(t, store, gmail, sync);
  const url = `${base}/accounts/live/messages/${raw.id}/attachments`;
  assert.equal((await fetch(`${url}/${legacy.attachments[0].id}`)).status, 404);
  const response = await fetch(`${url}/${legacy.attachments[1].id}`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition') || '', /^attachment; filename="?notes\.txt"?$/);
  assert.equal(await response.text(), 'Hello');
});

test('missing Gmail credentials prevent category changes, merges and merge undo', async (t) => {
  const { store, gmail, sync } = fixture(t);
  const first = { ...store.case('payment')!, id: 'first', accountId: 'live' };
  const second = { ...store.case('invoice')!, id: 'second', accountId: 'live' };
  store.saveCase(first);
  store.saveCase(second);
  const base = await api(t, store, gmail, sync);
  config.googleSecret = '';
  const category = await fetch(`${base}/cases/first`, {
    ...post({ category: 'tracking' }),
    method: 'PATCH',
  });
  assert.equal(category.status, 400);
  assert.match((await category.json()).error, /GOOGLE_CLIENT_SECRET/);
  assert.deepEqual(store.case('first'), first);
  const merge = await fetch(`${base}/cases/first/merge`, post({ sourceId: 'second' }));
  assert.equal(merge.status, 400);
  assert.deepEqual(store.case('second'), second);
  assert.deepEqual(store.merges('live'), []);
  const merged = store.merge(first, second);
  const undo = await fetch(`${base}/merges/${merged.id}/undo`, post());
  assert.equal(undo.status, 400);
  assert.equal(store.case('second'), undefined);
  assert.equal(store.merges('live')[0].undone, false);
});

test('development reset clears only the selected mailbox, preserves credentials, and allows backfill again', async (t) => {
  const { store, gmail, sync, account, tokens } = fixture(t);
  const first = { ...store.case('payment')!, id: 'first', accountId: 'live' };
  const second = { ...store.case('invoice')!, id: 'second', accountId: 'live' };
  store.saveCase(first);
  store.saveCase(second);
  store.saveMessage({ ...store.messages('demo')[0], id: raw.id, accountId: 'live', threadId: raw.threadId });
  store.associate('live', raw.threadId, second.id);
  store.merge(first, second);
  store.saveAccount({ ...account, lastSync: 'yesterday', syncError: 'old error' });
  const demo = {
    messages: store.messages('demo'),
    cases: store.cases('demo'),
    associations: store.associations('demo'),
  };
  const base = await api(t, store, gmail, sync);
  const calls = mailbox(t, gmail);
  const reset = () => fetch(`${base}/accounts/live/reset`, post());
  const busy = await sync.withLock('live', reset);
  assert.equal(busy.status, 400);
  assert.equal(store.messages('live').length, 1);
  config.development = false;
  assert.equal((await reset()).status, 404);
  assert.equal(store.messages('live').length, 1);
  config.development = true;
  assert.equal((await reset()).status, 200);
  assert.equal((await reset()).status, 200);
  for (const table of ['messages', 'cases', 'associations', 'merges', 'label_jobs'])
    assert.equal(
      store.db.prepare(`SELECT count(*) AS count FROM ${table} WHERE account_id=?`).get('live')?.count,
      0,
    );
  assert.deepEqual(store.account('live'), account);
  assert.deepEqual(store.tokens('live'), tokens);
  assert.equal(store.historyId('live'), null);
  assert.deepEqual(store.messages('demo'), demo.messages);
  assert.deepEqual(store.cases('demo'), demo.cases);
  assert.deepEqual(store.associations('demo'), demo.associations);
  assert.deepEqual(calls, []);
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      answers: {
        category: { choice: 'unimportant', confidence: 0.99, probabilities: { unimportant: 0.99 } },
        reply: { noul: 0.01 },
        action: { noul: 0.01 },
        information: { noul: 0.01 },
      },
    }),
  );
  assert.deepEqual(await sync.backfill('live', 1), { imported: 1 });
  assert.equal(store.message('live', raw.id)?.id, raw.id);
  assert.equal(store.historyId('live'), 'new-cursor');
});
