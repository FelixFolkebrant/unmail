import { expect, type Locator, type Page, test } from '@playwright/test';
import type { Bootstrap, Case, Mail } from '../../shared/types';

async function useConversation(page: Page, emails: (Partial<Mail> & { html?: string })[], demo = true) {
  const account = { id: 'demo', email: 'felix@example.com', name: 'Felix', demo, connected: true };
  const threadId = 'test-thread';
  const item: Case = {
    id: 'sarah',
    accountId: account.id,
    category: 'conversations',
    status: 'open',
    title: 'Confirm your second interview',
    who: 'Sarah Mitchell',
    email: 'sarah@example.com',
    updatedAt: '2026-11-17T10:00:00Z',
    summary: '',
    source: '',
    context: '',
    kind: 'conversation',
    details: '',
    identifiers: [],
    entities: [],
    topics: [],
    notes: [],
    documents: [],
    draft: '',
  };
  const data: Bootstrap = {
    account,
    accounts: [account],
    cases: [item],
    associations: [{ caseId: item.id, threadId }],
    merges: [],
    config: { google: false, openrouter: false, development: false },
    messages: emails.map(({ html, ...mail }, index) => ({
      id: `thread-mail-${index}`,
      accountId: account.id,
      threadId,
      subject: item.title,
      from: item.who,
      fromEmail: item.email,
      to: account.email,
      receivedAt: new Date(Date.UTC(2026, 10, 17, 9, index)).toISOString(),
      body: '',
      bodyFormat: html ? 'html' : 'text',
      snippet: mail.body?.split('\n')[0] ?? '',
      outgoing: false,
      inInbox: true,
      labels: [],
      attachments: [],
      ...mail,
    })),
  };
  await page.route('**/messages/*/html', (route) => {
    const index = Number(new URL(route.request().url()).pathname.match(/thread-mail-(\d+)\/html$/)?.[1]);
    return route.fulfill({ json: { html: emails[index]?.html ?? null } });
  });
  await page.route('**/api/bootstrap?*', (route) => route.fulfill({ json: data }));
}

test('anchors message actions to their trigger and links to Gmail', async ({ page }) => {
  await useConversation(page, [{ body: 'Hello' }, { body: 'Reply', outgoing: true }], false);
  await page.goto('/#conversations/sarah');

  for (const message of await page.locator('.thread-message').all()) {
    const trigger = message.getByRole('button', { name: 'Message actions' });
    await trigger.click();
    const menu = message.locator('.popover');
    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.y).toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height);
    expect(menuBox!.x).toBeLessThan(triggerBox!.x + triggerBox!.width);
    expect(menuBox!.x + menuBox!.width).toBeGreaterThan(triggerBox!.x);
    await expect(menu.getByRole('link', { name: 'Open in Gmail' })).toHaveAttribute(
      'href',
      'https://mail.google.com/mail/u/?authuser=felix%40example.com#all/test-thread',
    );
    await trigger.click();
  }
});

async function showFullMail(page: Page, message: Locator) {
  await message.getByRole('button', { name: 'Message actions' }).click();
  await message.getByRole('button', { name: 'Show full mail' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Full mail', exact: true })).toBeVisible();
  return dialog;
}

test('opens the latest message on mobile and keeps the subject pinned while reading older mail', async ({
  page,
}) => {
  await useConversation(page, [
    { body: Array.from({ length: 60 }, (_, index) => `Older message paragraph ${index + 1}.`).join('\n\n') },
    {
      from: 'Taylor Park',
      fromEmail: 'taylor@example.com',
      body: 'Here’s a reply from another participant.',
    },
    {
      outgoing: true,
      body: 'This is the latest message.',
      html: `<p>This is the latest message.</p>${'<p>More of the latest email.</p>'.repeat(45)}`,
    },
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#conversations');
  await page.getByRole('button', { name: /Confirm your second interview/ }).click();

  const messages = page.locator('.thread-message');
  const scroll = page.locator('.thread-scroll');
  const subject = page.getByRole('heading', { name: 'Confirm your second interview', exact: true, level: 1 });
  const latestText = messages.last().frameLocator('iframe').getByText('This is the latest message.');
  await expect(latestText).toBeInViewport();
  await expect(page.locator('.thread-participants')).toHaveText('Sarah Mitchell, Taylor Park');
  await expect(messages.last()).toContainText('You');
  const pinnedY = (await subject.boundingBox())?.y;

  await scroll.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(messages.first()).toBeInViewport();
  await expect(subject).toBeInViewport();
  expect((await subject.boundingBox())?.y).toBe(pinnedY);
  await page.getByRole('button', { name: 'Back to conversations' }).click();
  await page.getByRole('button', { name: /Confirm your second interview/ }).click();
  await expect(latestText).toBeInViewport();
});

test('keeps verified Outlook, Gmail, and Apple Mail quotes in the full-mail view', async ({ page }) => {
  const first = 'Thursday at 14:00 is available for the whole group.';
  const second = 'Thursday works for me.';
  const third = 'I’ll book the room.';
  const then = 'On Tue, 17 Nov 2026 at 10:00, Taylor <taylor@example.com> wrote:';
  const htmlThen = 'On Tue, 17 Nov 2026 at 10:00, Taylor &lt;taylor@example.com&gt; wrote:';
  const htmlAppleThen = '17 nov. 2026 kl. 10:15 skrev Morgan &lt;morgan@example.com&gt;:';
  const outlook = [
    'Från: Sarah <sarah@example.com>',
    'Skickat: 17 november 2026',
    'Till: Taylor',
    'Ämne: Interview',
  ];
  const htmlOutlook = outlook.join('<br>\n').replace('<sarah@example.com>', '&lt;sarah@example.com&gt;');
  await useConversation(page, [
    { body: first, attachments: [{ id: '1', name: 'agenda.pdf', mimeType: 'application/pdf', size: 42 }] },
    {
      body: `${second}\n\n________________________________\n${outlook.join('\n')}\n\n${first}`,
      html: `<p>${second}</p><hr><div id="divRplyFwdMsg">${htmlOutlook}</div><p>${first}</p>`,
    },
    {
      body: `${third}\n\n${then}\n> ${second}\n> ------------------------------\n${outlook.map((line) => `> *${line.replace(':', ':*')}`).join('\n')}\n> ${first}`,
      html: `<p>${third}</p><div class="gmail_quote"><div>${htmlThen}</div><blockquote><p>${second}</p><hr><div>${htmlOutlook}</div><p>${first}</p></blockquote></div>`,
    },
    {
      body: 'I’ll share the invitation.',
      html: `<p>I’ll share the invitation.</p><p>Best, Morgan</p><div>${htmlAppleThen}</div><blockquote type="cite"><p>${third}</p><div class="gmail_quote"><div>${htmlThen}</div><blockquote><p>${second}</p><hr><div>${htmlOutlook}</div><p>${first}</p></blockquote></div></blockquote>`,
    },
    {
      body: 'Thanks for coordinating.',
      html: `<p>Thanks for coordinating.</p><p>— Sam</p><div>&gt; ${htmlAppleThen}<br>&gt;<br>&gt; ${first}</div>`,
    },
    {
      body: 'See the updated details.',
      html: `<p>See the updated details.</p><div class="gmail_quote"><div>${htmlThen}</div><blockquote><a href="https://example.com/new-directions">${first}</a></blockquote></div>`,
    },
    { body: `Thanks!\n\n${then}\n> ${first}` },
    { body: `One adjustment.\n\n${then}\n> ${first}\n> The room has changed to 301.` },
    { subject: 'Fwd: Interview', body: `For reference.\n\n${then}\n> ${first}` },
  ]);
  await page.goto('/#conversations/sarah');
  const messages = page.locator('.thread-message');
  await expect(messages).toHaveCount(9);
  await expect(messages.first().getByRole('link', { name: 'agenda.pdf' })).toBeVisible();
  const original = await showFullMail(page, messages.first());
  await expect(original.getByRole('link', { name: 'agenda.pdf' })).toBeVisible();
  await original.getByRole('button', { name: 'Close dialog' }).click();
  await expect(messages.first().getByRole('button', { name: 'Message actions' })).toBeFocused();

  for (const index of [1, 2, 3, 4]) {
    const message = messages.nth(index);
    await message.scrollIntoViewIfNeeded();
    const body = message.frameLocator('iframe');
    await expect(body.locator('body')).toContainText(
      [second, third, 'I’ll share the invitation.', 'Thanks for coordinating.'][index - 1],
    );
    await expect(body.getByText(first, { exact: false })).toHaveCount(0);
    if (index === 3) await expect(body.getByText('Best, Morgan')).toBeVisible();
    if (index === 4) await expect(body.getByText('— Sam')).toBeVisible();
    const dialog = await showFullMail(page, message);
    await expect(dialog.frameLocator('iframe').getByText(first, { exact: index !== 4 })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(body.getByText(first, { exact: false })).toHaveCount(0);
  }
  await messages.nth(5).scrollIntoViewIfNeeded();
  await expect(messages.nth(5).frameLocator('iframe').getByRole('link', { name: first })).toBeVisible();

  const plain = messages.nth(6);
  await expect(plain.getByText(first, { exact: false })).toHaveCount(0);
  const dialog = await showFullMail(page, plain);
  await expect(dialog.getByText(first, { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByText('Quoted history', { exact: false })).toHaveCount(0);
  await expect(messages.nth(7).getByText('The room has changed to 301.', { exact: false })).toBeVisible();
  await expect(messages.last().getByText(first, { exact: false })).toBeVisible();
});

test('omits marked and repeated signatures from conversation bubbles and restores them in full mail', async ({
  page,
}) => {
  const signature = 'Med vänlig hälsning,\nSarah Mitchell\nsarah@example.com';
  await useConversation(page, [
    {
      body: `This is my first reply.\n\n${signature}`,
      html: '<p>This is my first reply.</p><div>Med&nbsp;vänlig hälsning,<br>Sarah Mitchell<br>sarah@example.com</div>',
    },
    { body: `This is my second reply.\n\n${signature}` },
    {
      body: `I’m sharing someone else’s contact details.\n\n${signature}`,
      from: 'Morgan Chen',
      fromEmail: 'morgan@example.com',
    },
    {
      body: 'See you there.',
      html: '<p>See you there.</p><div><span class="gmail_signature_prefix">-- </span><br><div data-smartmail="gmail_signature">Marked signature</div></div><p>P.S. Bring ID.</p>',
    },
    { body: 'I’ve made the reservation.\r\n\r\n-- \r\nText signature' },
    { body: 'One last thing.\n\n-- \nAn uncertain footer\nP.S. The door code has changed.' },
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#conversations/sarah');
  const messages = page.locator('.thread-message');
  await messages.first().scrollIntoViewIfNeeded();
  await expect(messages.first().frameLocator('iframe').locator('body')).toHaveText('This is my first reply.');
  await expect(messages.nth(1).locator('.mail-body')).toHaveText('This is my second reply.');
  await expect(messages.nth(2).locator('.mail-body')).toContainText('sarah@example.com');
  const marked = messages.nth(3);
  await marked.scrollIntoViewIfNeeded();
  await expect(marked.frameLocator('iframe').getByText('P.S. Bring ID.')).toBeVisible();
  await expect(marked.frameLocator('iframe').getByText('Marked signature')).toHaveCount(0);
  await expect(messages.nth(4).locator('.mail-body')).toHaveText('I’ve made the reservation.');
  await expect(messages.last().getByText('The door code has changed.', { exact: false })).toBeVisible();
  const dialog = await showFullMail(page, marked);
  await expect(dialog.frameLocator('iframe').getByText('Marked signature')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  const textDialog = await showFullMail(page, messages.nth(4));
  await expect(textDialog.getByText('Text signature', { exact: false })).toBeVisible();
});
