import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { Gmail, parseGmailMessage } from '../server/providers/gmail.ts';
import { seedDemo } from '../server/seed.ts';
import { type Extraction, findMatch, ingest } from '../server/services/cases.ts';
import { SyncService } from '../server/services/sync.ts';
import { Store } from '../server/store.ts';
import type { Case, Identifier, Mail } from '../shared/types.ts';

function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-test-'));
  const store = new Store(directory);
  seedDemo(store);
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return store;
}
const identifier = (value: string, issuer = 'DHL', type = 'tracking'): Identifier => ({
  value,
  issuer,
  type,
});
const extraction = (category: Case['category'], props: Partial<Extraction> = {}): Extraction => ({
  category,
  title: 'A new update',
  summary: 'An update',
  kind: 'Delivery',
  source: 'DHL',
  context: '',
  details: 'Details',
  draft: '',
  identifiers: [],
  entities: ['DHL'],
  topics: [],
  confidence: 0.95,
  uncertain: false,
  ...props,
});
const mail = (threadId = 'new-thread', props: Partial<Mail> = {}): Mail => ({
  id: 'new-message',
  accountId: 'demo',
  threadId,
  subject: 'A new update',
  from: 'Sarah Mitchell',
  fromEmail: 'sarah@example.com',
  to: 'felix@example.com',
  receivedAt: '2026-11-20T10:00:00Z',
  body: 'A new message',
  snippet: 'A new message',
  outgoing: false,
  inInbox: true,
  labels: ['INBOX'],
  attachments: [],
  ...props,
});

test('exact matches require identifier type and issuer, and refuse ambiguous matches', (t) => {
  const store = fixture(t);
  const item = store.case('headphones')!;
  assert.equal(findMatch([item], [identifier('dhl 829104365')])?.id, item.id);
  assert.equal(findMatch([item], [identifier('DHL-829104365', 'PostNord')]), undefined);
  assert.equal(findMatch([item], [identifier('DHL-829104365', 'DHL', 'order')]), undefined);
  assert.equal(findMatch([item, { ...item, id: 'collision' }], [identifier('DHL-829104365')]), undefined);
  assert.equal(findMatch([item], []), undefined);
});

test('new mail reopens every lifecycle, retaining notes and documents', (t) => {
  const store = fixture(t);
  for (const [id, category, status, expected] of [
    ['github', 'updates', 'seen', 'unseen'],
    ['payment', 'tasks', 'completed', 'open'],
    ['headphones', 'tracking', 'resolved', 'open'],
    ['sarah', 'conversations', 'resolved', 'open'],
  ] as const) {
    const item = store.case(id)!;
    store.saveCase({
      ...item,
      status,
      snoozedUntil: '2099-01-01T00:00:00Z',
      notes: [{ id: 'note', text: 'Keep this', createdAt: item.updatedAt }],
    });
    const thread = store.associations('demo').find((a) => a.caseId === id)!.threadId;
    const result = ingest(store, mail(thread, { id: `new-${id}` }), extraction(category));
    assert.equal(result.id, id);
    assert.equal(result.status, expected);
    assert.equal(result.snoozedUntil, undefined);
    assert.equal(result.notes[0].text, 'Keep this');
  }
});

test('category transitions reuse a case; manual corrections persist', (t) => {
  const store = fixture(t);
  const item = store.case('application')!;
  const thread = store.associations('demo').find((a) => a.caseId === item.id)!.threadId;
  const invitation = ingest(store, mail(thread), extraction('conversations'));
  assert.equal(invitation.id, item.id);
  assert.equal(invitation.category, 'conversations');
  const reply = ingest(
    store,
    mail(thread, { id: 'reply', outgoing: true, receivedAt: '2026-11-21T10:00:00Z' }),
    extraction('conversations'),
  );
  assert.equal(reply.status, 'waiting');
  store.saveCase({ ...reply, category: 'tracking', manualCategory: true });
  const corrected = ingest(
    store,
    mail(thread, { id: 'next', receivedAt: '2026-11-22T10:00:00Z' }),
    extraction('updates'),
  );
  assert.equal(corrected.category, 'tracking');
});

test('backfilling older mail never reopens or rewinds a newer case', (t) => {
  const store = fixture(t);
  const item = store.case('headphones')!;
  store.saveCase({ ...item, status: 'resolved' });
  const thread = store.associations('demo').find((a) => a.caseId === item.id)!.threadId;
  const result = ingest(store, mail(thread, { receivedAt: '2026-10-01T10:00:00Z' }), extraction('tracking'));
  assert.equal(result.status, 'resolved');
  assert.equal(result.updatedAt, item.updatedAt);
  assert.equal(store.message('demo', 'new-message')?.threadId, thread);
});

test('cross-thread matching keeps original Gmail threads and account boundaries', (t) => {
  const store = fixture(t);
  const result = ingest(
    store,
    mail('another-thread'),
    extraction('tracking', { identifiers: [identifier('DHL-829104365')] }),
  );
  assert.equal(result.id, 'headphones');
  assert.equal(store.caseForThread('demo', 'another-thread')?.id, 'headphones');
  const other = ingest(
    store,
    mail('another-thread', { accountId: 'other' }),
    extraction('tracking', { identifiers: [identifier('DHL-829104365')] }),
  );
  assert.notEqual(other.id, 'headphones');
});

test('merges undo thread ownership and matching metadata while preserving later notes', (t) => {
  const store = fixture(t);
  const target = store.case('headphones')!;
  const source = store.case('chair')!;
  source.identifiers = [identifier('PN123', 'PostNord')];
  source.notes = [{ id: 'source-note', text: 'Chair note', createdAt: source.updatedAt }];
  store.saveCase(source);
  const originalThreads = store.associations('demo').filter((a) => a.caseId === source.id);
  const merged = store.merge(target, source);
  assert.equal(store.case(source.id), undefined);
  assert.equal(store.caseForThread('demo', originalThreads[0].threadId)?.id, target.id);
  const current = store.case(target.id)!;
  store.saveCase({
    ...current,
    notes: [...current.notes, { id: 'later', text: 'After merging', createdAt: '2026-11-21T00:00:00Z' }],
  });
  store.undoMerge(merged.id);
  assert.equal(store.caseForThread('demo', originalThreads[0].threadId)?.id, source.id);
  assert.equal(store.case(target.id)?.notes.at(-1)?.text, 'After merging');
  assert.equal(store.case(source.id)?.notes[0].text, 'Chair note');
  assert.equal(findMatch([store.case(target.id)!], [identifier('PN123', 'PostNord')]), undefined);
  assert.throws(() => store.undoMerge(merged.id), /already been undone/);
});

test('OAuth tokens remain encrypted on disk and never enter account JSON', (t) => {
  const store = fixture(t);
  const account = { id: 'live', name: 'Test', email: 'test@example.com', demo: false, connected: true };
  store.saveAccount(account, {
    access_token: 'sensitive-access',
    refresh_token: 'sensitive-refresh',
    expires_at: Date.now() + 1000,
  });
  assert.equal(store.tokens('live').refresh_token, 'sensitive-refresh');
  const row = store.db.prepare('SELECT data,tokens FROM accounts WHERE id=?').get('live')!;
  assert.ok(!String(row.tokens).includes('sensitive'));
  assert.ok(!String(row.data).includes('token'));
});

function mockGmail(t: TestContext, store: Store) {
  const client = new Gmail(store);
  const calls: {
    path: string;
    body: { ids?: string[]; addLabelIds?: string[]; removeLabelIds?: string[] };
  }[] = [];
  t.mock.method(
    client,
    'call',
    async (
      _account: string,
      path: string,
      body: { ids?: string[]; addLabelIds?: string[]; removeLabelIds?: string[] },
    ) => {
      if (path === 'labels')
        return {
          labels: [
            { id: 'unimportant', name: 'Unmail/Unimportant' },
            { id: 'tasks', name: 'Unmail/Tasks' },
            { id: 'review', name: 'Unmail/Review' },
          ],
        };
      calls.push({ path, body });
      return {};
    },
  );
  return { client, calls };
}

test('only Unimportant removes INBOX; reclassification restores app-archived mail', async (t) => {
  const store = fixture(t);
  const { client, calls } = mockGmail(t, store);
  const incoming = mail();
  store.saveMessage(incoming);
  await client.applyCategory('demo', [incoming], 'unimportant');
  assert.ok(calls[0].body.removeLabelIds?.includes('INBOX'));
  const archived = store.message('demo', incoming.id)!;
  assert.equal(archived.inInbox, false);
  assert.equal(archived.archivedByUnmail, true);
  calls.length = 0;
  await client.applyCategory('demo', [archived], 'tasks');
  assert.ok(!calls[0].body.removeLabelIds?.includes('INBOX'));
  assert.deepEqual(calls[1].body.addLabelIds, ['INBOX']);
  assert.equal(store.message('demo', incoming.id)?.inInbox, true);
});

test('important mail preserves pre-existing archives and Sent; uncertain mail is never archived', async (t) => {
  const store = fixture(t);
  const { client, calls } = mockGmail(t, store);
  const archived = mail('archived', { inInbox: false, labels: [] });
  await client.applyCategory('demo', [archived], 'tasks');
  assert.ok(!calls.some((c) => c.body.addLabelIds?.includes('INBOX')));
  assert.equal(store.message('demo', archived.id)?.inInbox, false);
  calls.length = 0;
  await client.applyCategory('demo', [mail()], 'unimportant', true);
  assert.ok(!calls.some((c) => c.body.removeLabelIds?.includes('INBOX')));
});

test('failed label jobs survive for retry', async (t) => {
  const store = fixture(t);
  const account = { id: 'live', name: 'Live', email: 'live@example.com', demo: false, connected: true };
  store.saveAccount(account);
  const item = { ...store.case('payment')!, id: 'live-case', accountId: 'live' };
  store.saveCase(item);
  store.queueLabels(item);
  const client = new Gmail(store);
  const service = new SyncService(store, client);
  let fail = true;
  t.mock.method(client, 'applyCategory', async () => {
    if (fail) throw new Error('Gmail unavailable');
  });
  await assert.rejects(service.flushLabels('live'), /Gmail unavailable/);
  assert.deepEqual(store.labelJobs('live'), [item.id]);
  fail = false;
  await service.flushLabels('live');
  assert.deepEqual(store.labelJobs('live'), []);
});

test('Gmail parsing keeps both body formats and preserves attachment metadata', () => {
  const parsed = parseGmailMessage(
    {
      id: 'mail',
      threadId: 'thread',
      snippet: 'Preview',
      internalDate: '1795000000000',
      labelIds: ['INBOX'],
      payload: {
        headers: [
          { name: 'From', value: 'Sarah Mitchell <sarah@example.com>' },
          { name: 'To', value: 'felix@example.com' },
          { name: 'Subject', value: 'Interview' },
        ],
        parts: [
          {
            mimeType: 'text/plain',
            body: { data: Buffer.from('Thursday works — tack!').toString('base64url') },
          },
          {
            mimeType: 'text/html',
            body: {
              data: Buffer.from('<p>Thursday works — <strong>tack!</strong></p>').toString('base64url'),
            },
          },
          {
            filename: 'brief.pdf',
            mimeType: 'application/pdf',
            body: { size: 1024, attachmentId: 'attachment' },
          },
        ],
      },
    },
    'live',
    'felix@example.com',
  );
  assert.equal(parsed.from, 'Sarah Mitchell');
  assert.equal(parsed.fromEmail, 'sarah@example.com');
  assert.equal(parsed.body, 'Thursday works — tack!');
  assert.equal(parsed.bodyFormat, 'html');
  assert.equal(parsed.htmlBody, '<p>Thursday works — <strong>tack!</strong></p>');
  assert.equal(parsed.attachments[0].gmailAttachmentId, 'attachment');
});

test('HTML-only Gmail bodies produce readable text and ignore attached HTML documents', () => {
  const html = '<style>.order { color:green }</style><p>Hej &amp; tack!<br>Order: &#49;34</p>';
  const parsed = parseGmailMessage(
    {
      id: 'mail',
      threadId: 'thread',
      snippet: 'Preview',
      internalDate: '1795000000000',
      payload: {
        mimeType: 'multipart/mixed',
        parts: [
          { mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } },
          {
            mimeType: 'text/html',
            headers: [{ name: 'Content-Disposition', value: 'attachment' }],
            body: { data: Buffer.from('<p>Attached report</p>').toString('base64url') },
          },
        ],
      },
    },
    'live',
    'felix@example.com',
  );
  assert.equal(parsed.body, 'Hej & tack!\nOrder: 134');
  assert.equal(parsed.htmlBody, html);
});

test('Gmail attachment lists exclude MIME resources embedded in the message body', () => {
  const parsed = parseGmailMessage(
    {
      id: 'mail',
      threadId: 'thread',
      snippet: 'Preview',
      internalDate: '1795000000000',
      payload: {
        mimeType: 'multipart/mixed',
        parts: [
          {
            mimeType: 'multipart/related',
            headers: [{ name: 'Content-Type', value: 'multipart/related; start="<body@example.com>"' }],
            parts: [
              { filename: 'logo.png', mimeType: 'image/png', body: { attachmentId: 'logo' } },
              {
                mimeType: 'text/html',
                headers: [{ name: 'Content-ID', value: '<body@example.com>' }],
                body: {
                  data: Buffer.from('<p>See the files.</p><img src="cid:signature@example.com">').toString(
                    'base64url',
                  ),
                },
              },
            ],
          },
          {
            filename: 'footer.png',
            mimeType: 'image/png',
            headers: [{ name: 'Content-Disposition', value: ' Inline; filename="footer.png"' }],
            body: { attachmentId: 'footer' },
          },
          {
            filename: 'signature.png',
            mimeType: 'image/png',
            headers: [{ name: 'Content-ID', value: '<signature@example.com>' }],
            body: { attachmentId: 'signature' },
          },
          {
            filename: 'noname',
            mimeType: 'image/png',
            headers: [
              { name: 'Content-Disposition', value: 'attachment' },
              { name: 'Content-ID', value: '<signature@example.com>' },
            ],
            body: { attachmentId: 'photo' },
          },
          { filename: 'brief.pdf', mimeType: 'application/pdf', body: { attachmentId: 'brief' } },
          {
            mimeType: 'application/octet-stream',
            headers: [{ name: 'Content-Disposition', value: 'attachment' }],
            body: { attachmentId: 'unnamed-file' },
          },
        ],
      },
    },
    'live',
    'felix@example.com',
  );
  assert.equal(parsed.attachmentsChecked, true);
  assert.deepEqual(
    parsed.attachments.map(({ id, name, gmailAttachmentId }) => [id, name, gmailAttachmentId]),
    [
      ['mail-3', 'noname', 'photo'],
      ['mail-4', 'brief.pdf', 'brief'],
      ['mail-unnamed-5', 'Attachment', 'unnamed-file'],
    ],
  );
});
