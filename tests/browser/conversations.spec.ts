import { expect, type Locator, type Page, test } from '@playwright/test';
import type { Bootstrap, Case, Mail } from '../../shared/types';

async function useConversation(
  page: Page,
  emails: (Partial<Mail> & { html?: string })[],
  fields?: Partial<Case>,
  demo = true,
  customize?: (data: Bootstrap) => void,
) {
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
    ...fields,
  };
  const data: Bootstrap = {
    account,
    accounts: [account],
    cases: [item],
    associations: [{ caseId: item.id, threadId }],
    merges: [],
    projects: [],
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
  customize?.(data);
  await page.route('**/messages/*/html', (route) => {
    const index = Number(new URL(route.request().url()).pathname.match(/thread-mail-(\d+)\/html$/)?.[1]);
    return route.fulfill({ json: { html: emails[index]?.html ?? null } });
  });
  await page.route('**/api/bootstrap?*', (route) => route.fulfill({ json: data }));
  return data;
}

test('contacts include outgoing recipients and combine saved aliases across open and closed conversations', async ({
  page,
}) => {
  const file = { id: 'key', name: 'agenda.pdf', mimeType: 'application/pdf', size: 42 };
  const data = await useConversation(
    page,
    [
      { threadId: 'old-thread', fromEmail: 'sarah.home@example.com', subject: 'Initial interview' },
      { subject: 'Interview agenda', attachments: [file] },
      {
        from: 'Felix',
        fromEmail: 'felix@example.com',
        outgoing: true,
        to: 'Guests: "Rivera, Ana" <ana@example.com>, Sarah <SARAH@example.com>, felix@example.com;',
        subject: 'Confirming the agenda',
      },
    ],
    { status: 'waiting' },
    false,
    (data) => {
      const [current] = data.cases;
      data.account.senderPhotoSources = ['contacts'];
      data.cases.push({ ...current, id: 'old', title: 'Initial interview', status: 'resolved' });
      data.associations.push({ caseId: 'old', threadId: 'old-thread' });
      data.projects.push({
        id: 'interviews',
        name: 'Interviews',
        accountId: data.account.id,
        folders: [],
        threadIds: ['test-thread', 'old-thread'],
      });
    },
  );
  await page.route('**/sender-photos', (route) => route.fulfill({ json: {} }));
  await page.route('**/contact-name', (route) => {
    expect(route.request().method()).toBe('PATCH');
    const { name, emails } = route.request().postDataJSON();
    expect(emails).toEqual(['sarah@example.com', 'sarah.home@example.com']);
    data.contactNames = Object.fromEntries(emails.map((email: string) => [email, name]));
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/contact-directory', (route) =>
    route.fulfill({
      json: {
        saved: [
          {
            name: 'Sarah Mitchell',
            emails: ['sarah@example.com', 'sarah.home@example.com'],
            organizations: [{ company: 'Example Studio', title: 'Creative Director' }],
            phones: ['+46 70 555 01 00'],
            websites: ['https://example.com/'],
          },
        ],
        photos: {},
      },
    }),
  );

  await page.goto('/#conversations/sarah');
  const reader = page.getByRole('region', { name: 'Confirm your second interview' });
  await expect(reader).toBeVisible();
  const listPane = page.locator('.conversation-list');
  const originalWidth = (await listPane.boundingBox())!.width;
  await page.getByRole('tab', { name: 'Contacts' }).click();
  const list = listPane.getByRole('list', { name: 'Contacts', exact: true });
  const search = page.getByRole('searchbox', { name: 'Search contacts' });
  await expect(list.getByRole('listitem')).toHaveText([
    /Rivera, Ana.*ana@example.com/,
    /Sarah Mitchell.*sarah@example.com/,
  ]);
  expect((await listPane.boundingBox())!.width).toBe(originalWidth);
  await expect(reader).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Conversation context' })).toBeVisible();
  await search.fill('ANA RIVERA');
  const ana = list.getByRole('listitem');
  await expect(ana).toHaveCount(1);
  const compose = ana.getByRole('link', { name: 'Write new mail to Rivera, Ana' });
  await expect(compose.locator('svg')).toHaveClass(/lucide-mail-plus/);
  const gmail = new URL((await compose.getAttribute('href'))!);
  expect(gmail.origin).toBe('https://mail.google.com');
  expect(gmail.searchParams.get('view')).toBe('cm');
  expect(gmail.searchParams.get('to')).toBe('ana@example.com');
  expect(gmail.searchParams.get('authuser')).toBe('felix@example.com');
  await page.context().route('https://mail.google.com/**', (route) => route.fulfill({ body: 'Gmail' }));
  const [gmailTab] = await Promise.all([page.waitForEvent('popup'), compose.click()]);
  await expect(gmailTab).toHaveURL(gmail.href);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await gmailTab.close();

  await search.fill('nobody');
  await expect(page.getByText('No matching contacts')).toBeVisible();
  await search.fill('sarah.home@example.com');
  await expect(list.getByRole('listitem')).toHaveCount(1);

  const viewContact = list.getByRole('button', { name: 'View contact for Sarah Mitchell' });
  const dialog = page.getByRole('dialog', { name: 'Sarah Mitchell' });
  await viewContact.click();
  await expect(dialog.getByRole('heading', { name: 'Open conversations' })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 850, height: 700 });
  await expect(reader).toBeVisible();
  await expect(viewContact).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(reader).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Conversation context' })).toBeHidden();
  await viewContact.getByText('Sarah Mitchell', { exact: true }).click();
  await expect(dialog.getByRole('list', { name: 'Email addresses' })).toContainText('sarah.home@example.com');
  await expect(dialog.getByText('Creative Director · Example Studio')).toBeVisible();
  await expect(dialog.getByText('+46 70 555 01 00')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'https://example.com/' })).toBeVisible();
  await expect(dialog.getByText('Confirming the agenda')).toBeVisible();
  await expect(dialog.getByText('Sent by you', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Waiting for reply')).toBeVisible();
  await expect(dialog.getByText('First seen')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Interviews' })).toHaveCount(1);
  await expect(dialog.getByRole('link', { name: 'agenda.pdf' })).toHaveAttribute('download', 'agenda.pdf');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(viewContact).toBeFocused();

  await viewContact.press('Enter');
  await dialog.getByRole('button', { name: 'Rename' }).click();
  const nameInput = dialog.getByRole('textbox', { name: 'Contact name' });
  await expect(nameInput).toBeFocused();
  await expect(nameInput).toHaveValue('Sarah Mitchell');
  await nameInput.fill('Sam Mitchell');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  const renamedDialog = page.getByRole('dialog', { name: 'Sam Mitchell' });
  await expect(renamedDialog).toBeVisible();
  await renamedDialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.goto('/#conversations');
  await page.reload();
  await page.getByRole('tab', { name: 'Contacts' }).click();
  await search.fill('Sam Mitchell');
  await list.getByRole('button', { name: 'View contact for Sam Mitchell' }).click();
  await renamedDialog.getByRole('button', { name: 'Initial interview' }).click();
  await expect(renamedDialog).toBeHidden();
  await expect(page).toHaveURL(/#conversations\/old$/);
  await expect(
    page.getByRole('heading', { name: 'Initial interview', exact: true }).filter({ visible: true }),
  ).toBeVisible();
});

test('anchors message actions to their trigger and links to Gmail', async ({ page }) => {
  await useConversation(page, [{ body: 'Hello' }, { body: 'Reply', outgoing: true }], undefined, false);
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

test('shows shared conversation context by default and lets each participant be selected', async ({
  page,
}) => {
  await useConversation(
    page,
    [
      { body: 'Can you both make it on Thursday?' },
      {
        from: 'Taylor Park',
        fromEmail: 'taylor@example.com',
        body: 'I’ll send a calendar invite.',
        attachments: [{ id: 'agenda', name: 'agenda.pdf', mimeType: 'application/pdf', size: 42 }],
      },
      { from: 'Morgan Lee', fromEmail: 'morgan@example.com', body: 'I can make it too.' },
      { from: 'Taylor', fromEmail: 'Taylor@example.com', body: 'The room is booked.' },
      { from: 'Felix', fromEmail: 'felix@example.com', outgoing: true, body: 'Thursday works for me.' },
    ],
    {
      summary: 'Interview scheduling summary.',
      context: 'Second interview with the design team.',
      nextAction: {
        label: 'Confirm',
        title: 'Confirm Thursday',
        description: 'Taylor will send an invitation.',
      },
      notes: [{ id: 'prep', text: 'Bring your portfolio.', createdAt: '2026-11-17T10:00:00Z' }],
    },
  );
  await page.goto('/#overview');

  const overviewRow = page.getByRole('button', {
    name: /Confirm your second interview.*Thursday works for me/,
  });
  await expect(overviewRow.locator('.conversation-avatars .sender-avatar')).toHaveText(['TP', 'ML']);
  await expect(overviewRow).not.toContainText(
    /Sarah Mitchell|Taylor Park|Morgan Lee|Interview scheduling summary/,
  );
  const overviewDate = overviewRow.locator('time');
  await expect(overviewDate).toBeVisible();
  await expect(overviewDate).toHaveAttribute('datetime', '2026-11-17T10:00:00Z');
  await overviewRow.click();
  await expect(page).toHaveURL(/#conversations\/sarah$/);

  const row = page.getByRole('button', { name: /Confirm your second interview.*Thursday works for me/ });
  await expect(row.locator('.conversation-avatars .sender-avatar')).toHaveText(['TP', 'ML']);
  await expect(row).not.toContainText(/Sarah Mitchell|Taylor Park|Morgan Lee|Interview scheduling summary/);

  const context = page.getByRole('complementary', { name: 'Conversation context' });
  const conversation = context.getByRole('button', { name: 'Conversation', exact: true });
  const speakers = context.getByRole('region', { name: 'Participants' });
  const taylor = speakers.getByRole('button', { name: 'Taylor Park', exact: true });
  const related = context.getByText('Related context', { exact: true });
  const notes = context.getByText('My notes', { exact: true });
  const files = context.getByText('Files & documents', { exact: true });
  const nextAction = context.getByText('Taylor will send an invitation.');
  const note = context.getByText('Bring your portfolio.');
  const attachment = context.getByRole('link', { name: 'agenda.pdf' });

  await expect(conversation).toHaveAttribute('aria-pressed', 'true');
  await expect(speakers.getByRole('button')).toHaveCount(3);
  await expect(speakers.getByRole('button', { name: 'Sarah Mitchell', exact: true })).toBeVisible();
  await expect(speakers.getByRole('button', { name: 'Morgan Lee', exact: true })).toBeVisible();
  await expect(speakers.getByRole('button', { name: 'You', exact: true })).toHaveCount(0);
  await expect(page.locator('.reply-area')).not.toContainText('Taylor will send an invitation.');
  await expect(nextAction).toBeVisible();
  await expect(note).toBeVisible();
  await expect(attachment).toHaveAttribute(
    'href',
    '/api/accounts/demo/messages/thread-mail-1/attachments/agenda',
  );

  await related.click();
  await notes.click();
  await files.click();
  await expect(nextAction).toBeHidden();
  await expect(note).toBeHidden();
  await expect(attachment).toBeHidden();

  await taylor.click();
  await expect(taylor).toHaveAttribute('aria-pressed', 'true');
  await expect(related).toBeHidden();
  await expect(context.getByText('taylor@example.com', { exact: true })).toBeVisible();
  await expect(context.getByRole('button', { name: /The room is booked/ })).toBeVisible();
  await expect(context.getByText('Can you both make it on Thursday?')).toBeHidden();
  await context.getByRole('button', { name: /I’ll send a calendar invite/ }).click();
  await expect(page.locator('.thread-message').nth(1)).toBeFocused();

  await conversation.click();
  await expect(context.getByText('taylor@example.com', { exact: true })).toBeHidden();
  await expect(note).toBeHidden();
  await notes.click();
  await expect(note).toBeVisible();
});

test('conversation rows align dates and text and share hover styling across views', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00Z'));
  await useConversation(
    page,
    [{ body: 'Can you make it?' }, { from: 'Taylor Park', fromEmail: 'taylor@example.com' }],
    undefined,
    true,
    (data) => {
      data.cases.push({
        ...data.cases[0],
        id: 'coffee',
        title: 'Coffee catch-up',
        updatedAt: '2026-11-18T10:00:00Z',
      });
    },
  );
  const single = page.getByRole('button', { name: /Sarah Mitchell.*Coffee catch-up/ });
  const group = page.getByRole('button', { name: /Confirm your second interview/ });
  const groupDate = group.locator('time');

  for (const view of ['overview', 'conversations']) {
    await page.goto(`/#${view}`);
    await expect(single.locator('.sender-avatar')).toHaveCount(1);
    await expect(group.locator('.sender-avatar')).toHaveCount(2);
    const singleHeading = (await single.locator('.conversation-row-heading').boundingBox())!;
    const groupHeading = (await group.locator('.conversation-row-heading').boundingBox())!;
    expect(groupHeading.x).toBe(singleHeading.x);
    const singleDateBox = (await single.locator('time').boundingBox())!;
    const groupDateBox = (await groupDate.boundingBox())!;
    expect(groupDateBox.x + groupDateBox.width).toBe(singleDateBox.x + singleDateBox.width);
    const singleDateOffset = singleDateBox.y - singleHeading.y;
    const groupDateOffset = groupDateBox.y - groupHeading.y;
    expect(Math.abs(groupDateOffset - singleDateOffset)).toBeLessThan(0.5);
    await expect(groupDate).toHaveText('17 Nov');
    await group.hover();
    await expect(group).toHaveCSS('background-color', 'rgb(240, 240, 243)');
    await expect(group).toHaveCSS('transition-property', 'background-color');
  }

  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#overview');
  await single.press('Tab');
  await expect(group).toBeFocused();
  await expect(group).toHaveCSS('outline-offset', '-2px');
  await expect(groupDate).toBeInViewport();
  await expect(group).toHaveCSS('transition-property', 'none');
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

test('omits a Gmail quote when its formatted content matches the original', async ({ page }) => {
  const invitation = 'Your interview starts at 14:00 on Thursday.';
  const header = 'On Tue, 17 Nov 2026 at 10:00, Sarah &lt;sarah@example.com&gt; wrote:';
  const link = 'https://example.com/interview';
  const original = `<div style="FONT-SIZE:14px"><p>${invitation}</p><table><tr><td><a href="${link}">Video call</a></td></tr></table><div data-smartmail="gmail_signature">Sarah</div></div>`;
  const copy = original
    .replace('FONT-SIZE:14px', 'font-size: 14px;')
    .replace(' data-smartmail="gmail_signature"', '');
  const originalText = `${invitation}\n\nVideo call <${link}>\n\nSarah`;
  const quoteText = `On Tue, 17 Nov 2026 at 10:00, Sarah <sarah@example.com> wrote:\n${originalText
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')}`;
  const reply = (intro: string, quote: string) => ({
    body: `${intro}\n\n${quoteText}`,
    html: `<p>${intro}</p><div class="gmail_quote gmail_quote_container"><div>${header}</div><blockquote class="gmail_quote">${quote}\n</blockquote></div>`,
  });
  const updatedLink = 'https://example.com/updated-interview';
  await useConversation(page, [
    { body: originalText, html: original },
    reply('Please confirm you can attend.', copy),
    reply('Use the updated details below.', copy.replace(link, updatedLink)),
  ]);
  await page.goto('/#conversations/sarah');

  const messages = page.locator('.thread-message');
  const reminder = messages.nth(1);
  await reminder.scrollIntoViewIfNeeded();
  await expect(reminder.frameLocator('iframe').locator('body')).toHaveText('Please confirm you can attend.');
  const dialog = await showFullMail(page, reminder);
  await expect(dialog.frameLocator('iframe').getByRole('link', { name: 'Video call' })).toHaveAttribute(
    'href',
    link,
  );
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(
    messages.last().frameLocator('iframe').getByRole('link', { name: 'Video call' }),
  ).toHaveAttribute('href', updatedLink);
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
