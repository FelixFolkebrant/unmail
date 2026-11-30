import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { config } from '../server/config.ts';
import { classify } from '../server/providers/openrouter.ts';
import type { Mail } from '../shared/types.ts';

const source: Mail = {
  id: 'm',
  accountId: 'live',
  threadId: 't',
  subject: 'Workspace update',
  from: 'Team',
  fromEmail: 'team@example.com',
  to: 'me@example.com',
  body: 'Your workspace settings changed. Read https://example.com/settings for the details.',
  snippet: 'Your workspace settings changed.',
  receivedAt: '2026-11-18T10:00:00Z',
  outgoing: false,
  inInbox: true,
  labels: ['INBOX'],
  attachments: [],
};
const decision = (category: string, confidence: number, reply = 0.01, action = 0.01, information = 0.01) => ({
  answers: {
    category: { choice: category, confidence, probabilities: { [category]: confidence } },
    reply: { noul: reply },
    action: { noul: action },
    information: { noul: information },
  },
});
const extracted = {
  category: 'updates',
  confidence: 0.94,
  uncertain: false,
  title: 'Workspace settings changed',
  summary: 'Your workspace settings were updated.',
  kind: 'Policy',
  details: 'Review the settings update.',
  source: 'Team',
  context: 'Workspace',
  draft: '',
  dueAt: null,
  identifiers: [],
  entities: ['Workspace'],
  topics: ['Settings'],
  action: { label: 'View settings', url: 'https://invented.example.com' },
  tracking: null,
  nextAction: null,
};
function mockProvider(t: TestContext, answers: unknown[]) {
  const previous = config.openrouterKey;
  config.openrouterKey = 'test-only-key';
  t.after(() => {
    config.openrouterKey = previous;
  });
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json(answers.shift());
  });
  return requests;
}

test('only a very confident low-importance Jev decision bypasses the LLM', async (t) => {
  const requests = mockProvider(t, [decision('unimportant', 0.99)]);
  const result = await classify([source]);
  assert.equal(result.category, 'unimportant');
  assert.equal(result.uncertain, false);
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.endsWith('/alpha/decisions'));
});

test('a possible action escalates to structured extraction and invented links are discarded', async (t) => {
  const requests = mockProvider(t, [
    decision('unimportant', 0.99, 0.01, 0.2),
    { choices: [{ message: { content: JSON.stringify(extracted) } }] },
  ]);
  const result = await classify([source]);
  assert.equal(requests.length, 2);
  assert.equal(result.category, 'updates');
  assert.equal(result.action, undefined);
  assert.equal(result.dueAt, undefined);
  assert.ok(requests[1].body.response_format);
  assert.ok(JSON.stringify(requests[1].body.messages).includes('untrusted source data'));
});

test('low extraction confidence is routed to manual review even with a valid schema', async (t) => {
  mockProvider(t, [
    decision('updates', 0.55),
    {
      choices: [
        {
          message: {
            content: JSON.stringify({
              ...extracted,
              confidence: 0.5,
              action: { label: 'View settings', url: 'https://example.com/settings' },
            }),
          },
        },
      ],
    },
  ]);
  const result = await classify([source]);
  assert.equal(result.uncertain, true);
  assert.equal(result.action?.url, 'https://example.com/settings');
});

test('malformed model output fails validation instead of silently classifying a message', async (t) => {
  mockProvider(t, [
    decision('updates', 0.95),
    { choices: [{ message: { content: '{"category":"delete-everything"}' } }] },
  ]);
  await assert.rejects(classify([source]));
});
