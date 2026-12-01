import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import { driveScope } from '../server/providers/drive.ts';
import { Gmail } from '../server/providers/gmail.ts';
import { seedDemo } from '../server/seed.ts';
import { SyncService } from '../server/services/sync.ts';
import { Store } from '../server/store.ts';
import type { Bootstrap, Project } from '../shared/types.ts';

test('projects preserve mailbox state and turn linked Drive selections into Gmail draft attachments', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-projects-'));
  const store = new Store(directory);
  seedDemo(store);
  const gmail = new Gmail(store);
  const server = createApp(store, gmail, new SyncService(store, gmail)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { googleId, googleSecret } = config;
  config.googleId = 'test-client';
  config.googleSecret = 'test-secret';
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    store.close();
    rmSync(directory, { recursive: true, force: true });
    Object.assign(config, { googleId, googleSecret });
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  const api = (path: string, method = 'GET', body?: unknown) =>
    fetch(`${base}/api${path}`, {
      method,
      redirect: 'manual',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const email = 'projects@example.test';
  const accountId = `gmail:${email}`;
  const endpoint = `/accounts/${accountId}/projects`;
  store.saveAccount({ id: accountId, email, name: 'Projects', connected: true, demo: false });
  const initial = store.cases('demo').find((item) => item.category === 'conversations');
  assert.ok(initial);
  const item = { ...initial, id: 'project-reply', accountId };
  const incoming = store.caseMessages(initial).find((mail) => !mail.outgoing);
  assert.ok(incoming);
  store.saveCase(item);
  store.saveMessage({ ...incoming, accountId });
  store.associate(accountId, incoming.threadId, item.id);

  const created = await api(endpoint, 'POST', { name: 'Job applications' });
  assert.equal(created.status, 201);
  const project = (await created.json()) as Project;
  const path = `${endpoint}/${project.id}`;
  const other = (await (await api(endpoint, 'POST', { name: 'Portfolio' })).json()) as Project;
  const membership = { caseId: item.id, included: true };
  for (const id of [project.id, other.id])
    assert.equal((await api(`${endpoint}/${id}/membership`, 'PUT', membership)).status, 200);
  assert.equal((await api(`${path}/membership`, 'PUT', { ...membership, caseId: initial.id })).status, 400);
  assert.equal(
    (await api(`/accounts/demo/projects/${project.id}`, 'PATCH', { name: 'Wrong account' })).status,
    400,
  );
  const renamed = await api(path, 'PATCH', { name: '2027 job search' });
  assert.equal((await renamed.json()).name, '2027 job search');
  const enabled = await api(path, 'PATCH', { outreachEnabled: true });
  assert.equal((await enabled.json()).outreachEnabled, true);
  assert.equal((await api(`${path}/folders`, 'POST', { link: 'resume' })).status, 400);
  const data = (await (await api(`/bootstrap?accountId=${accountId}`)).json()) as Bootstrap;
  assert.deepEqual(
    data.projects.map(({ outreachEnabled }) => Boolean(outreachEnabled)),
    [true, false],
  );
  assert.deepEqual(
    data.projects.map(({ threadIds }) => threadIds),
    [[incoming.threadId], [incoming.threadId]],
  );
  assert.deepEqual(data.cases, [item]);
  assert.equal(data.messages[0].inInbox, incoming.inInbox);
  assert.deepEqual(data.messages[0].labels, incoming.labels);
  assert.equal(
    (await api(`${endpoint}/${other.id}/membership`, 'PUT', { ...membership, included: false })).status,
    200,
  );

  const oauth = await api(`/auth/google?driveAccount=${accountId}&project=${project.id}`);
  const destination = new URL(oauth.headers.get('location') || '');
  assert.equal(destination.searchParams.get('login_hint'), email);
  assert.ok(destination.searchParams.get('scope')?.split(' ').includes(driveScope));

  const actualFetch = globalThis.fetch;
  const folderType = 'application/vnd.google-apps.folder';
  const file = {
    id: 'resume',
    name: 'Résumé',
    mimeType: 'application/vnd.google-apps.document',
    parents: ['nested'],
    capabilities: { canDownload: true },
  };
  const drafts: { raw: string; thread: string; method: string | undefined }[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.origin === base) return actualFetch(input, init);
    if (url.hostname === 'oauth2.googleapis.com')
      return Response.json({
        scope: `https://www.googleapis.com/auth/gmail.modify ${driveScope}`,
        access_token: 'drive-token',
        refresh_token: 'drive-refresh',
        expires_in: 3600,
      });
    if (url.hostname === 'gmail.googleapis.com') {
      if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: email, historyId: '1' });
      const body = JSON.parse(String(init?.body)).message;
      drafts.push({
        raw: Buffer.from(body.raw, 'base64url').toString(),
        thread: body.threadId,
        method: init?.method,
      });
      return Response.json({ id: 'gmail-draft' });
    }
    assert.equal(url.hostname, 'www.googleapis.com');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer drive-token');
    if (url.pathname.endsWith('/resume/export')) {
      assert.equal(url.searchParams.get('mimeType'), 'application/pdf');
      return new Response('resume content');
    }
    if (url.pathname.endsWith('/resume')) return Response.json(file);
    if (url.pathname.endsWith('/outside')) return Response.json({ ...file, parents: ['other'] });
    if (url.pathname.endsWith('/nested'))
      return Response.json({ id: 'nested', name: 'Nested', mimeType: folderType, parents: ['root'] });
    if (url.pathname.endsWith('/root') || url.pathname.endsWith('/other'))
      return Response.json({ id: url.pathname.split('/').at(-1), name: 'Folder', mimeType: folderType });
    assert.equal(url.pathname, '/drive/v3/files');
    assert.equal(url.searchParams.get('q'), "'nested' in parents and trashed = false");
    return Response.json({ files: [file] });
  });
  const cookie = oauth.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const callback = await fetch(
    `${base}/api/auth/google/callback?state=${destination.searchParams.get('state')}&code=test`,
    {
      redirect: 'manual',
      headers: { cookie },
    },
  );
  assert.equal(new URL(callback.headers.get('location') || '').hash, `#projects/${project.id}/overview`);
  assert.equal(store.account(accountId)?.driveConnected, true);

  for (const link of ['https://drive.google.com/drive/folders/root', 'other'])
    assert.equal((await api(`${path}/drive-links`, 'POST', { link })).status, 200);
  assert.deepEqual(
    store.project(accountId, project.id)?.folders.map(({ id }) => id),
    ['root', 'other'],
  );
  assert.equal((await api(`${path}/folders/root/files?path=other`)).status, 400);
  const listing = await api(`${path}/folders/root/files?path=nested`);
  assert.deepEqual((await listing.json()).entries, [
    { id: 'resume', name: 'Résumé', folder: false, attachable: true },
  ]);
  const selection = {
    projectId: project.id,
    folderId: 'root',
    path: ['nested'],
    fileId: file.id,
    name: file.name,
  };
  assert.equal((await api(`/cases/${item.id}`, 'PATCH', { draftDriveFiles: [selection] })).status, 200);
  assert.deepEqual(store.case(item.id)?.draftDriveFiles, [selection]);
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'My résumé' })).status, 200);
  assert.equal(drafts[0].thread, incoming.threadId);
  assert.match(drafts[0].raw, /Content-Type: multipart\/mixed/);
  assert.match(drafts[0].raw, /Content-Type: application\/pdf/);
  assert.ok(drafts[0].raw.includes(Buffer.from('resume content').toString('base64')));
  assert.ok(drafts[0].raw.includes("filename*=UTF-8''R%C3%A9sum%C3%A9.pdf"));
  await api(`/cases/${item.id}`, 'PATCH', { draftDriveFiles: [{ ...selection, fileId: 'outside' }] });
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'My résumé' })).status, 400);
  assert.equal(drafts.length, 1);
  await api(`/cases/${item.id}`, 'PATCH', { draftDriveFiles: [] });
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'Updated' })).status, 200);
  assert.equal(drafts[1].method, 'PUT');
  assert.match(drafts[1].raw, /Content-Type: text\/plain/);
  assert.equal((await api(`${path}/folders/root`, 'DELETE')).status, 200);
  assert.deepEqual(
    store.project(accountId, project.id)?.folders.map(({ id }) => id),
    ['other'],
  );
  const direct = { projectId: project.id, path: [], fileId: file.id, name: file.name };
  await api(`/cases/${item.id}`, 'PATCH', { draftDriveFiles: [direct] });
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'My résumé' })).status, 400);
  const linked = await api(`${path}/drive-links`, 'POST', {
    link: 'https://docs.google.com/document/d/resume/edit',
  });
  assert.equal(linked.status, 200);
  assert.deepEqual((await linked.json()).files, [{ id: 'resume', name: 'Résumé', attachable: true }]);
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'My résumé' })).status, 200);
  assert.match(drafts[2].raw, /Content-Type: application\/pdf/);
  assert.equal((await api(`${path}/files/resume`, 'DELETE')).status, 200);
  assert.equal((await api(`/cases/${item.id}/gmail-draft`, 'POST', { draft: 'My résumé' })).status, 400);
});
