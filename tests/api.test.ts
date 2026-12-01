import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import { Gmail } from '../server/providers/gmail.ts';
import { contactPhotoScopes } from '../server/providers/people.ts';
import { seedDemo } from '../server/seed.ts';
import { SyncService } from '../server/services/sync.ts';
import { Store } from '../server/store.ts';
import type { ContactDirectory } from '../shared/types.ts';

test('HTTP API protects local state, rejects invalid input, and binds OAuth to the initiating browser', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-api-'));
  const store = new Store(directory);
  seedDemo(store);
  const gmail = new Gmail(store);
  const sync = new SyncService(store, gmail);
  const oldId = config.googleId;
  const oldSecret = config.googleSecret;
  config.googleId = 'test.apps.googleusercontent.com';
  config.googleSecret = 'test-secret';
  const server = createApp(store, gmail, sync).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    store.close();
    rmSync(directory, { recursive: true, force: true });
    config.googleId = oldId;
    config.googleSecret = oldSecret;
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  const bootstrap = await fetch(`${base}/api/bootstrap`);
  assert.equal(bootstrap.status, 200);
  const data = (await bootstrap.json()) as { accounts: unknown[]; config: unknown };
  assert.ok(data.accounts.length);
  assert.ok(!JSON.stringify(data).includes('test-secret'));
  const denied = await fetch(`${base}/api/cases/payment`, {
    method: 'PATCH',
    headers: { origin: 'https://untrusted.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' }),
  });
  assert.equal(denied.status, 403);
  assert.equal(store.case('payment')?.status, 'open');
  const invalid = await fetch(`${base}/api/cases/payment`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'invented' }),
  });
  assert.equal(invalid.status, 400);
  const auth = await fetch(`${base}/api/auth/google`, { redirect: 'manual' });
  assert.equal(auth.status, 302);
  const destination = new URL(auth.headers.get('location') || '');
  assert.equal(destination.hostname, 'accounts.google.com');
  assert.deepEqual(destination.searchParams.get('scope')?.split(' '), [
    'https://www.googleapis.com/auth/gmail.modify',
    ...Object.values(contactPhotoScopes),
  ]);
  assert.ok(auth.headers.get('set-cookie')?.includes('HttpOnly'));
  const state = destination.searchParams.get('state');
  const forged = await fetch(`${base}/api/auth/google/callback?state=${state}&code=forged`, {
    redirect: 'manual',
  });
  assert.equal(forged.status, 302);
  assert.ok(
    new URL(forged.headers.get('location') || '').searchParams
      .get('error')
      ?.includes('sign-in session expired'),
  );
  assert.equal(store.accounts().length, 1);
  const account = store.account('demo');
  assert.ok(account);
  store.saveAccount({ ...account, demo: false });
  t.mock.method(gmail, 'applyCategory', async () => {
    const current = store.case('payment');
    assert.ok(current);
    store.saveCase({
      ...current,
      summary: 'A newer message arrived',
      notes: [{ id: 'concurrent', text: 'Keep this note', createdAt: new Date().toISOString() }],
    });
  });
  const moved = await fetch(`${base}/api/cases/payment`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'tracking' }),
  });
  assert.equal(moved.status, 200);
  assert.equal(store.case('payment')?.summary, 'A newer message arrived');
  assert.equal(store.case('payment')?.notes[0]?.text, 'Keep this note');
  assert.equal(store.case('payment')?.category, 'tracking');
});

test('Gmail sign-in adds sender photos for known addresses and preserves an existing mailbox', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-photos-'));
  const store = new Store(directory);
  seedDemo(store);
  const gmail = new Gmail(store);
  const server = createApp(store, gmail, new SyncService(store, gmail)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const oldId = config.googleId;
  const oldSecret = config.googleSecret;
  config.googleId = 'test.apps.googleusercontent.com';
  config.googleSecret = 'test-secret';
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    store.close();
    rmSync(directory, { recursive: true, force: true });
    config.googleId = oldId;
    config.googleSecret = oldSecret;
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  const get = (path: string, headers?: HeadersInit) =>
    fetch(`${base}/api${path}`, { redirect: 'manual', headers });
  const email = 'mailbox@example.test';
  const id = `gmail:${email}`;
  store.saveAccount({ id, email, name: 'Mailbox', connected: true, demo: false }, undefined, 'existing');
  const [mail] = store.messages('demo');
  const fromEmail = 'sender@example.test';
  store.saveMessage({ ...mail, accountId: id, fromEmail, outgoing: false });
  const conversation = store.cases('demo').find((item) => item.category === 'conversations');
  assert.ok(conversation);
  store.saveCase({ ...conversation, id: 'contact-case', accountId: id, status: 'resolved' });
  store.associate(id, mail.threadId, 'contact-case');
  const photoEndpoint = `/accounts/${encodeURIComponent(id)}/sender-photos`;
  const directoryEndpoint = `/accounts/${encodeURIComponent(id)}/contact-directory`;
  const photo = 'https://lh3.googleusercontent.com/sender';
  const person = (value: string, url: string, isDefault = false) => ({
    emailAddresses: [{ value }],
    photos: [{ url, default: isDefault }],
  });
  const realFetch = globalThis.fetch;
  let contactsRequests = 0;
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.origin === base) return realFetch(input, init);
    if (url.hostname === 'oauth2.googleapis.com')
      return Response.json({
        access_token: 'photo-token',
        refresh_token: 'refresh',
        expires_in: 3600,
        scope: `https://www.googleapis.com/auth/gmail.modify ${Object.values(contactPhotoScopes).join(' ')}`,
      });
    if (url.hostname === 'gmail.googleapis.com')
      return Response.json({ emailAddress: email, historyId: 'new-cursor' });
    assert.equal(url.hostname, 'people.googleapis.com');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer photo-token');
    assert.ok(url.searchParams.getAll('sources').includes('READ_SOURCE_TYPE_PROFILE'));
    contactsRequests++;
    if (url.pathname === '/v1/otherContacts')
      return Response.json({
        otherContacts: [person(fromEmail, 'https://lh3.googleusercontent.com/other-photo')],
      });
    if (url.searchParams.get('pageToken') === 'next')
      return Response.json({
        connections: [
          {
            ...person(fromEmail.toUpperCase(), photo),
            emailAddresses: [
              { value: 'alternate@example.test' },
              { value: fromEmail.toUpperCase(), metadata: { primary: true } },
              { value: 'profile@example.test', metadata: { source: { type: 'PROFILE' } } },
            ],
            names: [{ displayName: 'Saved Sender' }],
            organizations: [{ name: 'Studio', title: 'Director' }],
            phoneNumbers: [{ value: '+46 1234' }],
            urls: [{ value: 'https://example.test/' }],
          },
        ],
      });
    return Response.json({
      nextPageToken: 'next',
      connections: [
        person(fromEmail, 'https://lh3.googleusercontent.com/placeholder', true),
        person(fromEmail, 'https://images.example.test/untrusted'),
        person('unrelated@example.test', 'https://lh3.googleusercontent.com/unrelated'),
      ],
    });
  });

  assert.deepEqual(await (await get(photoEndpoint)).json(), {});
  assert.deepEqual(await (await get(directoryEndpoint)).json(), { saved: [], photos: {} });
  assert.equal(contactsRequests, 0);
  const consent = await get('/auth/google');
  const destination = new URL(consent.headers.get('location') || '');
  const callback = await get(`/auth/google/callback?state=${destination.searchParams.get('state')}&code=ok`, {
    Cookie: consent.headers.get('set-cookie')?.split(';')[0] || '',
  });
  assert.equal(callback.status, 302);
  assert.ok(callback.headers.get('location')?.includes('?account='));
  assert.equal(store.historyId(id), 'existing');
  assert.deepEqual(await (await get(photoEndpoint)).json(), { [fromEmail]: photo });
  assert.deepEqual(await (await get(photoEndpoint)).json(), { [fromEmail]: photo });
  const contactDirectory: ContactDirectory = await (await get(directoryEndpoint)).json();
  assert.deepEqual(contactDirectory.photos, { [fromEmail]: photo });
  const contacts = contactDirectory.saved.filter((contact) => contact.name);
  assert.deepEqual(contacts, [
    {
      name: 'Saved Sender',
      emails: [fromEmail, 'alternate@example.test'],
      organizations: [{ company: 'Studio', title: 'Director' }],
      phones: ['+46 1234'],
      websites: ['https://example.test/'],
    },
  ]);
  assert.ok(!JSON.stringify(contactDirectory).includes('unrelated@example.test'));
  assert.equal(contactsRequests, 3);

  const rename = (name: string) =>
    fetch(`${base}/api/accounts/${encodeURIComponent(id)}/contact-name`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: [fromEmail.toUpperCase(), 'alternate@example.test'], name }),
    });
  assert.equal((await rename('  My Contact  ')).status, 200);
  assert.equal((await rename('   ')).status, 400);
  assert.deepEqual(
    (await (await get(`/bootstrap?accountId=${encodeURIComponent(id)}`)).json()).contactNames,
    {
      [fromEmail]: 'My Contact',
      'alternate@example.test': 'My Contact',
    },
  );
  assert.deepEqual((await (await get('/bootstrap')).json()).contactNames, {});
});
