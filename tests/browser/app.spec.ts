import { expect, test } from '@playwright/test';
import type { Bootstrap, MailboxError, MailImportProgress } from '../../shared/types';

test('reference screens render on desktop and mobile without horizontal overflow', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const route of [
    'overview',
    'tasks',
    'updates',
    'tracking',
    'conversations/sarah',
    'mail',
    'settings',
  ]) {
    await page.goto(`/#${route}`);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('.app-loading')).toHaveCount(0);
    if (route === 'conversations/sarah') {
      await expect(page.getByRole('heading', { name: 'Conversations', exact: true })).toBeVisible();
      await expect(page.locator('.conversation-list').getByRole('heading', { level: 1 })).toHaveText(
        'Conversations',
      );
      const thread = await page.locator('.thread-header').boundingBox();
      const workspace = await page.locator('main').boundingBox();
      expect(thread!.y - workspace!.y).toBeLessThan(24);
    }
    await page.screenshot({
      path: testInfo.outputPath(`${route.replace('/', '-')}-desktop.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of [
    'overview',
    'tasks',
    'updates',
    'tracking',
    'conversations',
    'conversations/sarah',
    'mail',
  ]) {
    await page.goto(`/#${route}`);
    await expect(page.locator('main')).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    }));
    expect(dimensions.width, `${route}: page width`).toBeLessThanOrEqual(dimensions.viewportWidth);
    expect(dimensions.height, `${route}: page height`).toBeLessThanOrEqual(dimensions.viewportHeight);
    await page.screenshot({
      path: testInfo.outputPath(`${route.replace('/', '-')}-mobile.png`),
      fullPage: true,
    });
  }
  await page.goto('/#conversations/sarah');
  await page.getByRole('textbox', { name: 'Reply to Sarah Mitchell' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Open in Gmail', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Text size', exact: true }).click();
  const menu = await page.locator('.composer-tools .popover').boundingBox();
  expect(menu).not.toBeNull();
  expect(menu?.x).toBeGreaterThanOrEqual(54);
  expect((menu?.x || 0) + (menu?.width || 0)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Default', exact: true }).click();
  expect(errors).toEqual([]);
});

test('sidebar collapses to icons and remembers the chosen width', async ({ page }) => {
  await page.goto('/#overview');
  const sidebar = page.locator('.sidebar');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  const overview = navigation.getByRole('button', { name: 'Overview', exact: true });
  const collapse = sidebar.getByRole('button', { name: 'Collapse sidebar' });
  const expand = sidebar.getByRole('button', { name: 'Expand sidebar' });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(overview.getByText('Overview')).toBeVisible();
  const expandedWidth = (await sidebar.boundingBox())!.width;

  await collapse.focus();
  await collapse.press('Enter');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(expand).toBeFocused();
  await expect(overview.getByText('Overview')).toBeHidden();
  expect((await sidebar.boundingBox())!.width).toBeLessThan(expandedWidth);

  await navigation.getByRole('button', { name: /^Conversations/ }).click();
  await expect(page).toHaveURL(/#conversations$/);
  await page.reload();
  await expect(expand).toBeVisible();
  await expand.click();
  await expect(overview.getByText('Overview')).toBeVisible();
  expect((await sidebar.boundingBox())!.width).toBe(expandedWidth);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(collapse).toBeHidden();
  await expect(overview).toBeVisible();
  await expect(overview.getByText('Overview')).toBeHidden();
});

test('overview keeps Conversations, Tracking, and Tasks above the Updates row', async ({ page }) => {
  await page.goto('/#overview');
  await expect(page.locator('.app-loading')).toHaveCount(0);
  for (const width of [2000, 1440, 1000, 900, 390]) {
    await page.setViewportSize({ width, height: 960 });
    const sections = await page
      .locator('.overview-layout > section')
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON()));
    const [conversations, tracking, tasks, updates] = sections;
    if (width > 900) {
      expect(conversations.y).toBe(tracking.y);
      expect(tracking.y).toBe(tasks.y);
      expect(conversations.right).toBeLessThan(tracking.x);
      expect(tracking.right).toBeLessThan(tasks.x);
      expect(updates.y).toBeGreaterThanOrEqual(Math.max(conversations.bottom, tracking.bottom, tasks.bottom));
      expect(updates.x).toBe(conversations.x);
      expect(updates.right).toBe(tasks.right);
    } else {
      for (let index = 1; index < sections.length; index++) {
        expect(sections[index].y).toBeGreaterThanOrEqual(sections[index - 1].bottom);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('overview search finds and opens closed cases', async ({ page }) => {
  await page.goto('/#overview');
  const search = page.getByRole('textbox', { name: 'Search messages and cases' });
  await search.fill('Oliver');
  await page.getByRole('button', { name: /Thanks for the introduction/ }).click();
  await expect(page.getByRole('tab', { name: 'Done', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Reopen', exact: true })).toBeVisible();
});

test('overview search replaces the dashboard until cleared or dismissed', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/#overview');
    const search = page.getByRole('textbox', { name: 'Search messages and cases' });
    const results = page.getByRole('region', { name: 'Search results' });
    const overview = page.locator('.overview-layout');
    const uncertain = page.getByRole('heading', { name: 'Needs a category' });
    await search.focus();
    await expect(overview).toBeVisible();
    await expect(results).toHaveCount(0);

    await search.fill('Oliver');
    await expect(results.getByRole('button', { name: /Thanks for the introduction/ })).toBeVisible();
    await expect(overview).toHaveCount(0);
    await expect(uncertain).toHaveCount(0);
    await search.press('Tab');
    await expect(results).toBeVisible();

    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(overview).toBeVisible();
    await expect(uncertain).toBeVisible();
    await expect(results).toHaveCount(0);

    await search.fill('no-matching-mail-12345');
    await expect(results.getByText('No matching mail')).toBeVisible();
    await expect(overview).toHaveCount(0);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(overview).toBeVisible();
    await search.fill('   ');
    await expect(overview).toBeVisible();
    await expect(results).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('overview actions open the selected case and updates tools filter the list', async ({ page }) => {
  await page.goto('/#overview');
  const search = page.getByRole('button', { name: 'Search', exact: true });
  await search.click();
  await expect(page.getByRole('dialog', { name: 'Search mail' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();

  const task = page.getByRole('checkbox', { name: 'Complete Update your payment method', exact: true });
  await task.focus();
  await task.press('Space');
  const lastTask = page.locator('.task-preview').getByRole('checkbox').last();
  await expect(lastTask).toHaveAccessibleName('Reopen Update your payment method');
  await expect(lastTask).toBeChecked();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await lastTask.press('Space');
  await expect(task).toHaveCount(1);

  const pickup = page.getByRole('checkbox', { name: 'Mark Sony WH-1000XM5 headphones collected' });
  await pickup.focus();
  await pickup.press('Space');
  const collected = page.getByRole('checkbox', { name: 'Reopen Sony WH-1000XM5 headphones' });
  await expect(collected).toBeChecked();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await collected.press('Space');
  await expect(pickup).toHaveCount(1);

  await page.getByRole('button', { name: /GitHub 4 pull requests merged/ }).click();
  await expect(page).toHaveURL(/#updates\/github$/);
  const list = page.locator('.updates-list');
  await expect(page.getByRole('button', { name: 'Sort items' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Filter items' })).toHaveCount(1);
  await list.getByRole('button', { name: 'Sort items' }).click();
  await list.getByRole('button', { name: 'Sort by name' }).click();
  await list.getByRole('button', { name: 'Filter items' }).click();
  await list.getByPlaceholder('Filter items…').fill('receipts');
  await page.keyboard.press('Escape');
  await expect(list.locator('.update-row')).toHaveCount(1);
  await list.getByRole('button', { name: 'Filter items' }).click();
  await expect(list.getByPlaceholder('Filter items…')).toHaveValue('receipts');
  await list.getByRole('button', { name: 'Clear filters' }).click();
  await expect(list.locator('.update-row')).toHaveCount(4);
});

test('case views share a toolbar with a count, sort, filter, and history', async ({ page }) => {
  for (const [view, count] of [
    ['tasks', '6 tasks'],
    ['tracking', '4 items'],
    ['updates', '4 updates'],
  ]) {
    await page.goto(`/#${view}`);
    const list = page.locator(`.${view}-list`);
    const filter = page.getByRole('button', { name: 'Filter items' });
    await expect(filter).toHaveCount(1);
    const toolbar = list.locator('.list-tools');
    await expect(toolbar.getByText(count, { exact: true })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: / history$/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(list.getByRole('heading', { name: 'Up next', exact: true })).toHaveCount(0);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Sort items' })).toHaveCount(0);
    const sort = toolbar.getByRole('button', { name: 'Sort items' });
    await sort.press('Enter');
    await expect(sort).toHaveAttribute('aria-expanded', 'true');
    await expect(toolbar.getByRole('button', { name: 'Sort by priority' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await toolbar.getByRole('button', { name: 'Sort by name' }).press('Enter');
    await expect(sort).toBeFocused();
    await expect(sort).toHaveAttribute('aria-expanded', 'false');
    if (view === 'tasks') {
      await expect(list.getByRole('checkbox').first()).toHaveAccessibleName(
        'Complete Approve the revised project scope',
      );
    }
    await filter.click();
    await expect(list.getByPlaceholder('Filter items…')).toBeVisible();
    if (view === 'tasks') {
      await list.getByPlaceholder('Filter items…').fill('payment method');
      await expect(list.locator('.list-tools').getByText('1 task', { exact: true })).toBeVisible();
    }
    if (view === 'tracking') {
      await list.getByPlaceholder('Filter items…').fill('Northstar');
      await expect(toolbar.getByText('1 item', { exact: true })).toBeVisible();
      await expect(list.locator('.tracking-row')).toContainText('Application: Northstar');
    }
  }
});

test('overview limits update previews and scrolls longer lists', async ({ page }) => {
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const bootstrap: Bootstrap = await response.json();
    for (const category of ['conversations', 'tracking', 'tasks'] as const) {
      const example = bootstrap.cases.find((item) => item.category === category)!;
      bootstrap.cases.push(
        ...Array.from({ length: 5 }, (_, index) => ({
          ...example,
          id: `${example.id}-preview-${index}`,
        })),
      );
    }
    await route.fulfill({ response, json: bootstrap });
  });
  await page.goto('/#overview');
  await expect(page.locator('.digest-story')).toHaveCount(3);
  const updates = page.locator('.digest-strip').getByRole('button', { name: /^Updates / });
  await expect(updates).toHaveText('Updates 4');
  for (const [selector, visibleRows] of [
    ['.conversation-preview', 4],
    ['.deliveries', 3],
    ['.task-preview', 4],
  ] as const) {
    const dimensions = await page.locator(selector).evaluate((element) => ({
      height: element.clientHeight,
      scrollHeight: element.scrollHeight,
      rowHeight: element.firstElementChild!.getBoundingClientRect().height,
      rowGap: Number.parseFloat(getComputedStyle(element).rowGap) || 0,
    }));
    const previewHeight = dimensions.rowHeight * visibleRows + dimensions.rowGap * (visibleRows - 1);
    expect(Math.abs(dimensions.height - previewHeight)).toBeLessThan(1);
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.height);
  }
  await page.getByRole('checkbox', { name: 'Mark 4 pull requests merged seen' }).press('Space');
  await expect(updates).toHaveText('Updates 3');
  const seen = page.getByRole('checkbox', { name: 'Mark 4 pull requests merged unseen' });
  await expect(seen).toBeChecked();
  await expect(page.locator('.digest-story')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await seen.press('Space');
  await expect(updates).toHaveText('Updates 4');
  await updates.click();
  await expect(page).toHaveURL(/#updates$/);
});

test('tasks complete, reopen, snooze, persist, and unsnooze', async ({ page }) => {
  await page.goto('/#tasks/payment');
  await page.getByRole('button', { name: 'Mark complete', exact: true }).click();
  const lastTask = page.locator('.tasks-list').getByRole('checkbox').last();
  await expect(lastTask).toHaveAccessibleName('Reopen Update your payment method');
  await expect(lastTask).toBeChecked();
  await expect(page.getByRole('button', { name: 'Reopen task', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reopen task', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Complete Update your payment method', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Snooze', exact: true }).click();
  await page.getByRole('button', { name: 'Tomorrow at 09:00' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Filter items' }).click();
  await page.getByLabel('Show snoozed').check();
  await page.getByRole('button', { name: 'Filter items' }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Complete Update your payment method', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Update your payment method Notion/ }).click();
  await page.getByRole('button', { name: 'Unsnooze', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Snooze', exact: true })).toBeVisible();
});

test('checked tasks animate to the bottom and move to History on navigation or reload', async ({ page }) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (animation.id === 'case-reorder') this.setAttribute('data-task-reordered', 'true');
      return animation;
    };
  });
  await page.goto('/#tasks');
  const list = page.locator('.tasks-list');
  const task = list.getByRole('checkbox', { name: 'Complete Update your payment method', exact: true });
  const checked = page.getByRole('checkbox', { name: 'Reopen Update your payment method', exact: true });
  const course = list.getByRole('checkbox', { name: 'Complete Confirm your course enrollment', exact: true });
  const checkedCourse = list.getByRole('checkbox', {
    name: 'Reopen Confirm your course enrollment',
    exact: true,
  });
  const history = list.getByRole('button', { name: 'Task history', exact: true });

  await expect(page.getByRole('tablist')).toHaveCount(0);
  await course.press('Space');
  await expect(checkedCourse).toBeChecked();
  await task.press('Space');
  await expect(checked).toBeChecked();
  await expect(checked).toBeFocused();
  await expect(list.getByRole('checkbox').last()).toHaveAccessibleName('Reopen Update your payment method');
  await expect(list.locator('[data-task-reordered]').filter({ has: checked })).toHaveCount(1);
  await expect(list.getByRole('heading', { name: 'Completed', exact: true })).toHaveCount(0);
  await checkedCourse.press('Space');
  await expect(course).toBeVisible();

  await list.getByRole('button', { name: /^Update your payment method Notion/ }).click();
  await expect(history).toHaveAttribute('aria-pressed', 'false');
  await history.click();
  await expect(history).toHaveAttribute('aria-pressed', 'true');
  await expect(list.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  await expect(course).toHaveCount(0);
  await expect(checked).toBeChecked();
  await history.click();
  await expect(checked).toHaveCount(0);

  await history.click();
  await checked.press('Space');
  await history.click();
  await expect(task).toBeVisible();

  await task.press('Space');
  await expect(checked).toBeChecked();
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await navigation.getByRole('button', { name: 'Overview', exact: true }).click();
  await navigation.getByRole('button', { name: /^Tasks/ }).click();
  await expect(history).toHaveAttribute('aria-pressed', 'false');
  await expect(checked).toHaveCount(0);
  await history.click();
  await checked.press('Space');
  await history.click();
  await expect(task).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await list.getByRole('button', { name: 'Sort items' }).click();
  await list.getByRole('button', { name: 'Newest first' }).click();
  const taskBox = await list
    .locator('label.checkbox')
    .filter({ has: page.getByRole('checkbox', { name: 'Complete Update your payment method', exact: true }) })
    .boundingBox();
  await page.mouse.click(taskBox!.x - 8, taskBox!.y + taskBox!.height / 2);
  await expect(list.getByRole('checkbox').last()).toHaveAccessibleName('Reopen Update your payment method');
  await expect(checked).toBeChecked();
  await expect(list.locator('[data-task-reordered]')).toHaveCount(0);
  await page.reload();
  await expect(history).toHaveAttribute('aria-pressed', 'false');
  await expect(checked).toHaveCount(0);
  await page.goto('/#tasks/payment');
  await expect(history).toHaveAttribute('aria-pressed', 'true');
  await expect(checked).toBeChecked();
  await checked.press('Space');
  await history.click();
  await expect(task).toBeVisible();
});

test('seen updates stay at the bottom until the history view opens', async ({ page }) => {
  await page.goto('/#updates/github');
  const unseen = page.getByRole('checkbox', { name: 'Mark 4 pull requests merged seen', exact: true });
  const seen = page.getByRole('checkbox', { name: 'Mark 4 pull requests merged unseen', exact: true });
  const history = page.getByRole('button', { name: 'Update history' });
  const list = page.locator('.updates-list');
  await expect(unseen).toBeVisible();
  await unseen.press('Space');
  await expect(seen).toBeChecked();
  await expect(list.locator('.update-row').last()).toContainText('4 pull requests merged');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await history.click();
  await expect(
    page.getByRole('heading', { name: '4 pull requests merged', exact: true, level: 2 }),
  ).toBeVisible();
  await history.click();
  await expect(seen).toHaveCount(0);
  await history.click();
  await seen.press('Space');
  await history.click();
  await expect(unseen).toBeVisible();

  await list.getByRole('button', { name: 'Filter items' }).click();
  await list.getByPlaceholder('Filter items…').fill('pull requests merged');
  await page.keyboard.press('Escape');
  await list.getByRole('button', { name: 'Mark all seen' }).click();
  await expect(seen).toBeChecked();
  await seen.press('Space');
  await expect(unseen).toBeVisible();
});

test('update details remember both folds across emails and reloads', async ({ page }) => {
  await page.goto('/#updates/github');
  const list = page.locator('.updates-list');
  const detail = page.locator('.update-detail');
  const github = list.getByRole('button', { name: 'GitHub 4 pull requests merged' });
  const courses = list.getByRole('button', { name: 'Design Academy 3 course updates' });
  const overview = detail.getByRole('button', { name: 'Overview', exact: true });
  const original = detail.getByRole('button', { name: 'Original email', exact: true });
  const githubSummary = 'Navigation, search and accessibility fixes landed.';
  const coursesSummary = 'Two new lessons and a recording are ready.';
  const courseEmail = detail.getByText('Design systems: a new lesson is ready', { exact: false });

  await expect(github).toBeVisible();
  await expect(list.getByText(githubSummary)).toHaveCount(0);
  await expect(detail.getByText('Website refresh')).toHaveCount(0);
  await expect(detail.getByText(githubSummary)).toBeVisible();
  await expect(overview).toHaveAttribute('aria-expanded', 'true');
  await expect(original).toHaveAttribute('aria-expanded', 'true');

  await overview.focus();
  await overview.press('Enter');
  await courses.click();
  await expect(detail.getByRole('heading', { name: '3 course updates', level: 2 })).toBeVisible();
  await expect(overview).toHaveAttribute('aria-expanded', 'false');
  await expect(detail.getByText(coursesSummary)).toBeHidden();
  await expect(courseEmail).toBeVisible();

  await overview.click();
  await original.click();
  await expect(detail.getByText(coursesSummary)).toBeVisible();
  await expect(courseEmail).toBeHidden();
  await github.click();
  await expect(detail.getByText(githubSummary)).toBeVisible();
  await expect(original).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(overview).toHaveAttribute('aria-expanded', 'true');
  await expect(original).toHaveAttribute('aria-expanded', 'false');
  await courses.click();
  await original.click();
  await expect(courseEmail).toBeVisible();
});

test('sender photos appear across mail views with initials for missing or broken photos', async ({
  page,
  request,
}) => {
  const data: Bootstrap = await (await request.get('/api/bootstrap')).json();
  const sarah = data.cases.find((item) => item.id === 'sarah')!;
  const github = data.cases.find((item) => item.id === 'github')!;
  const courses = data.cases.find((item) => item.id === 'courses')!;
  const photo = 'https://lh3.googleusercontent.com/fixture-contact';
  const broken = 'https://lh3.googleusercontent.com/fixture-missing';
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const bootstrap: Bootstrap = await response.json();
    bootstrap.account.senderPhotoSources = ['contacts'];
    await route.fulfill({ response, json: bootstrap });
  });
  await page.route('**/sender-photos', (route) =>
    route.fulfill({ json: { [sarah.email]: photo, [github.email]: broken, [courses.email]: photo } }),
  );
  await page.route(photo, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>',
    }),
  );
  await page.route(broken, (route) => route.abort());
  await page.goto('/#conversations/sarah');
  await expect(page.locator('.conversation-row.selected img')).toHaveJSProperty('naturalWidth', 32);
  await expect(
    page
      .getByRole('complementary', { name: 'Conversation context' })
      .getByRole('button', { name: sarah.who })
      .locator('img'),
  ).toHaveJSProperty('naturalWidth', 32);
  await expect(page.locator('.thread-message.incoming img').last()).toHaveJSProperty('naturalWidth', 32);
  const failedPhoto = page.waitForEvent('requestfailed', { predicate: (failed) => failed.url() === broken });
  await page.goto('/#updates/github');
  await failedPhoto;
  await expect(page.locator('.update-row.selected .sender-avatar')).toHaveText('G');
  await expect(page.locator('.update-row.selected .sender-avatar img')).toHaveCount(0);
  const courseRow = page
    .locator('.updates-list')
    .getByRole('button', { name: 'Design Academy 3 course updates' });
  await expect(courseRow.locator('.sender-avatar img')).toHaveJSProperty('naturalWidth', 32);
  await expect(page.locator('.update-events article').first()).toContainText('From GitHub');
});

test('HTML updates isolate sender formatting and load HTTPS images automatically', async ({ page }) => {
  const html = `<!doctype html><html lang="sv"><head>
    <style>
      main { display: none; }
      .track-order { color: white; background: rgb(0, 151, 65); padding: 8px; }
      .order { background-image: url('/mail-fixture-css'); }
      .product { background-image: url('https://example.test/mail-fixture-background'); }
    </style>
    </head><body>
      <table width="600" class="order"><tr><td>
        <h2>Mottagningsbekräftelse</h2>
        <p>Hej!<br>Tack för din beställning.</p>
        <a class="track-order" href="https://example.test/track-order">Följ din beställning</a>
        <div class="product">
          <img src="https://example.test/mail-fixture-product" referrerpolicy="unsafe-url" alt="Graham Solid Knit">
          <picture><source srcset="https://example.test/mail-fixture-responsive"><img alt="Rick Regular pant"></picture>
        </div>
        <img src="/mail-fixture-pixel" width="1" height="1" alt="">
      </td></tr></table>
    </body></html>`;
  const imageRequests = new Map<string, string | undefined>();
  const imageBytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  await page.route('**/mail-fixture-*', (route) => {
    const request = route.request();
    imageRequests.set(request.url(), request.headers().referer);
    return route.fulfill({ contentType: 'image/gif', body: imageBytes });
  });
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const data: Bootstrap = await response.json();
    const thread = data.associations.find((association) => association.caseId === 'github')?.threadId;
    const message = data.messages.find((item) => item.threadId === thread);
    if (!message) throw new Error('Missing demo update message.');
    message.body = '.track-order { color: white; }\n<br>\nBroken cached text';
    message.bodyFormat = 'html';
    await page.route(`**/messages/${message.id}/html`, (htmlRoute) => htmlRoute.fulfill({ json: { html } }));
    await route.fulfill({ response, json: data });
  });
  await page.context().route('https://example.test/track-order', (route) => route.fulfill({ body: 'Order' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#updates/github');

  const frame = page.frameLocator('.update-events iframe');
  await expect(frame.getByRole('heading', { name: 'Mottagningsbekräftelse' })).toBeVisible();
  await expect(frame.getByText('Tack för din beställning.', { exact: false })).toBeVisible();
  const link = frame.getByRole('link', { name: 'Följ din beställning' });
  await expect(link).toHaveCSS('background-color', 'rgb(0, 151, 65)');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByText('Broken cached text')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(frame.getByRole('img', { name: 'Graham Solid Knit' })).toHaveJSProperty('naturalWidth', 1);
  await expect(frame.getByRole('img', { name: 'Rick Regular pant' })).toHaveJSProperty('naturalWidth', 1);
  await expect(page.getByRole('button', { name: /(?:load|hide) remote images/i })).toHaveCount(0);
  await expect
    .poll(() => Array.from(imageRequests.keys()).sort())
    .toEqual([
      'https://example.test/mail-fixture-background',
      'https://example.test/mail-fixture-product',
      'https://example.test/mail-fixture-responsive',
    ]);
  expect([...imageRequests.values()]).toEqual([undefined, undefined, undefined]);

  const popupPromise = page.waitForEvent('popup');
  await link.click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL('https://example.test/track-order');
  await popup.close();
});

test('Updates use the full reading pane and offer an overlay when an email overflows', async ({ page }) => {
  const subject = 'A wide update';
  const html = '<div style="width: 660px">A fixed-width email layout</div>';
  const email = 'reader@example.test';
  const laptop = { width: 1366, height: 900 };
  let threadId: string;
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const data: Bootstrap = await response.json();
    const association = data.associations.find((item) => item.caseId === 'github');
    const message = data.messages.find((item) => item.threadId === association?.threadId);
    if (!message) throw new Error('Missing demo update message.');
    threadId = message.threadId;
    data.account.demo = false;
    data.account.email = email;
    message.bodyFormat = 'html';
    message.subject = subject;
    await page.route(`**/messages/${message.id}/html`, (htmlRoute) => htmlRoute.fulfill({ json: { html } }));
    await route.fulfill({ response, json: data });
  });

  await page.setViewportSize(laptop);
  await page.goto('/#updates/github');
  const panel = page.locator('.update-detail');
  const inlineFrame = panel.locator('iframe');
  const prompt = panel.getByRole('button', { name: 'Open email in overlay' });
  await expect(inlineFrame.contentFrame().getByText('A fixed-width email layout')).toBeVisible();
  await expect(prompt).toBeHidden();
  const frameInset = await inlineFrame.evaluate((frame) => {
    const panel = frame.closest('.update-detail')!;
    const style = getComputedStyle(panel);
    return (
      panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - frame.clientWidth
    );
  });
  expect(Math.abs(frameInset)).toBeLessThan(2);

  await expect(panel.getByText('View original email', { exact: true })).toHaveCount(0);
  const actions = panel.getByRole('button', { name: 'Case actions' });
  await actions.click();
  const original = page.getByRole('menuitem', { name: 'View original email in Gmail' });
  await expect(original).toHaveAttribute(
    'href',
    `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}#all/${threadId!}`,
  );
  await expect(original.locator('img')).toHaveJSProperty('naturalWidth', 24);
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(inlineFrame).toBeHidden();
  await expect(panel.getByText('This email is too wide for the reading pane.')).toBeVisible();
  await prompt.click();
  const overlay = page.getByRole('dialog', { name: 'Full mail' });
  await expect(overlay.getByRole('heading', { name: subject })).toBeVisible();
  const overlayFrame = overlay.frameLocator('iframe');
  await expect(overlayFrame.getByText('A fixed-width email layout')).toBeVisible();
  await expect
    .poll(() => overlayFrame.locator('html').evaluate((root) => root.scrollWidth - root.clientWidth))
    .toBe(0);
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
  await expect(prompt).toBeFocused();

  await page.setViewportSize(laptop);
  await expect(prompt).toBeHidden();
  await expect(inlineFrame).toBeVisible();
});

test('tracking stays open until explicitly collected and can be reopened', async ({ page }) => {
  await page.goto('/#tracking/headphones');
  await page.getByRole('button', { name: 'Mark collected' }).click();
  const list = page.locator('.tracking-list');
  const collected = list.getByRole('checkbox', { name: 'Reopen Sony WH-1000XM5 headphones' });
  await expect(collected).toBeChecked();
  await expect(list.locator('.tracking-row').last()).toContainText('Sony WH-1000XM5 headphones');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  const history = list.getByRole('button', { name: 'Tracking history' });
  await history.click();
  await expect(
    page.getByRole('heading', { name: 'Sony WH-1000XM5 headphones', exact: true, level: 2 }),
  ).toBeVisible();
  await history.click();
  await expect(collected).toHaveCount(0);
  await history.click();
  await collected.press('Space');
  await history.click();
  await expect(
    list.getByRole('checkbox', { name: /Mark Sony WH-1000XM5 headphones collected/ }),
  ).toBeVisible();
});

test('conversation notes and files persist while AI fails visibly without credentials', async ({ page }) => {
  await page.goto('/#conversations/sarah');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Bring two portfolio projects.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Bring two portfolio projects.', { exact: true })).toBeVisible();
  await page.getByLabel('Upload document', { exact: true }).setInputFiles({
    name: 'interview-notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Portfolio notes'),
  });
  await expect(page.getByRole('link', { name: 'interview-notes.txt' })).toBeVisible();
  const originalDraft = await page.getByRole('textbox', { name: 'Reply to Sarah Mitchell' }).inputValue();
  await page.getByRole('button', { name: 'Refine with AI', exact: true }).click();
  await page.getByRole('button', { name: 'Make shorter', exact: true }).click();
  await expect(page.locator('.toast.error')).toContainText('Missing OPENROUTER_API_KEY');
  await expect(page.getByRole('textbox', { name: 'Reply to Sarah Mitchell' })).toHaveValue(originalDraft);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Reply to Sarah Mitchell' })).toHaveValue(originalDraft);
  await page.getByRole('tab', { name: /AI chat/ }).click();
  await page.getByRole('button', { name: 'What do I need to do next?', exact: true }).click();
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click();
  await expect(page.locator('.toast.error')).toContainText('Missing OPENROUTER_API_KEY');
  await expect(page.locator('.chat-message.ai')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toHaveCount(0);
});

test('uncertain mail can be classified and unimportant mail stays searchable', async ({ page }) => {
  await page.goto('/#overview');
  await page
    .getByRole('combobox', { name: 'Category for A quick thought about next month' })
    .selectOption('conversations');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Needs a category' })).toHaveCount(0);
  await page.getByRole('button', { name: 'All mail', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search all mail', exact: true }).fill('winter');
  await expect(page.getByRole('button', { name: 'Everlane', exact: true })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Category for Early access to our winter sale', exact: true })
    .selectOption('updates');
  await expect(
    page.getByRole('combobox', { name: 'Category for Early access to our winter sale', exact: true }),
  ).toHaveValue('updates');
});

test('case actions opens a flyout beside the parent menu with keyboard and hover support', async ({
  page,
}) => {
  await page.goto('/#tasks/payment');
  const actions = page.getByRole('button', { name: 'Case actions' });
  const menu = page.getByRole('menu', { name: 'Case actions' });
  const moveTo = menu.getByRole('menuitem', { name: 'Move to', exact: true });
  const destinations = page.getByRole('menu', { name: 'Move to' });

  await actions.press('Enter');
  await expect(moveTo).toBeFocused();
  await expect(destinations).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(destinations.getByRole('menuitemradio', { name: 'Conversations' })).toBeFocused();
  await expect(menu.getByRole('menuitem', { name: 'Manage projects' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(moveTo).toBeFocused();
  await expect(destinations).toBeHidden();

  await moveTo.hover();
  await expect(destinations).toBeVisible();
  const parent = (await menu.boundingBox())!;
  const flyout = (await destinations.boundingBox())!;
  expect(flyout.x).toBeGreaterThanOrEqual(8);
  expect(flyout.x + flyout.width).toBeLessThan(parent.x);
  const tracking = destinations.getByRole('menuitemradio', { name: 'Tracking' });
  await tracking.hover();
  await expect(tracking).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
  await expect(menu).toBeHidden();
});

test('case actions expands destinations in place on mobile and can move a case', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#tasks/payment');
  const menu = page.getByRole('menu', { name: 'Case actions' });
  const moveTo = menu.getByRole('menuitem', { name: 'Move to', exact: true });
  const destinations = menu.getByRole('group', { name: 'Move to' });
  const merge = menu.getByRole('menuitem', { name: 'Merge with another case' });

  await page.getByRole('button', { name: 'Case actions' }).click();
  await expect(destinations).toBeHidden();
  await moveTo.click();
  await expect(moveTo).toHaveAttribute('aria-expanded', 'true');
  await expect(merge).toBeInViewport();
  for (const [label, icon] of [
    ['Conversations', 'pantheon/conversations'],
    ['Tasks', 'pantheon/tasks'],
    ['Tracking', 'pantheon/tracking'],
    ['Updates', 'pantheon/updates'],
    ['Unimportant Remove from inbox', 'archive'],
  ]) {
    const option = destinations.getByRole('menuitemradio', { name: label, exact: true });
    await expect(option).toHaveAttribute('aria-checked', String(label === 'Tasks'));
    const iconUrl = new URL(`/icons/${icon}.svg`, page.url());
    await expect(option.locator('.interface-icon')).toHaveCSS('mask-image', `url("${iconUrl}")`);
  }
  await moveTo.click();
  await expect(destinations).toBeHidden();
  await moveTo.click();
  await destinations.getByRole('menuitemradio', { name: 'Tracking', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page.getByText('Moved to Tracking', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Update your payment method', exact: true, level: 2 }),
  ).toBeVisible();
});

test('cases merge reversibly and search finds closed cases', async ({ page, request }) => {
  await page.goto('/#tasks/payment');
  await page.getByRole('button', { name: 'Case actions' }).click();
  await page.getByRole('menuitem', { name: 'Merge with another case' }).click();
  await page.getByRole('textbox', { name: 'Search cases to merge' }).fill('November invoice');
  await page.getByRole('radio').check();
  await page.getByRole('button', { name: 'Merge cases', exact: true }).click();
  const merged: Bootstrap = await (await request.get('/api/bootstrap')).json();
  expect(merged.cases.some((c) => c.id === 'invoice')).toBe(false);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  const restored: Bootstrap = await (await request.get('/api/bootstrap')).json();
  expect(restored.cases.some((c) => c.id === 'invoice')).toBe(true);
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search messages and cases' }).fill('Oliver');
  await page.getByRole('button', { name: /Thanks for the introduction/ }).click();
  await expect(page.getByRole('tab', { name: 'Done', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Reopen', exact: true })).toBeVisible();
});

test('mailbox settings retain selections across pages and restore import progress after navigation', async ({
  page,
}) => {
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const data: Bootstrap = await response.json();
    data.account.demo = false;
    data.account.lastSync = '2026-11-30T10:51:00Z';
    data.config.development = false;
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/accounts/demo/sync', (route) => route.fulfill({ json: { imported: 2 } }));
  const candidates = [
    {
      id: 'one',
      from: 'Ada',
      fromEmail: 'ada@example.com',
      subject: 'Travel receipt',
      receivedAt: '2026-11-30T10:51:00Z',
      photoUrl: '/icons/github.png',
    },
    {
      id: 'two',
      from: 'Bea',
      fromEmail: 'bea@example.com',
      subject:
        'Lunch plans and a very long list of dates, times, locations, and other arrangements for everyone to review before deciding',
      receivedAt: '2026-11-29T10:51:00Z',
    },
    {
      id: 'three',
      from: 'Cam',
      fromEmail: 'cam@example.com',
      subject: 'Project update',
      receivedAt: '2026-11-28T10:51:00Z',
    },
  ];
  let olderPageRequests = 0;
  await page.route('**/api/accounts/demo/import-candidates*', (route) => {
    const older = new URL(route.request().url()).searchParams.get('pageToken');
    if (progress?.status === 'completed') return route.fulfill({ json: { messages: [candidates[1]] } });
    if (older && ++olderPageRequests === 1)
      return route.fulfill({ status: 502, json: { error: 'Could not load older emails.' } });
    return route.fulfill({
      json: older
        ? { messages: candidates.slice(2) }
        : { messages: candidates.slice(0, 2), nextPageToken: 'older' },
    });
  });
  await page.route('**/api/accounts/demo/import-candidates/one', (route) =>
    route.fulfill({
      json: {
        message: {
          ...candidates[0],
          accountId: 'demo',
          threadId: 'travel',
          to: 'felix@example.com',
          body: 'Original travel receipt',
          snippet: 'Original travel receipt',
          bodyFormat: 'html',
          attachments: [],
        },
        html: '<p>Original travel receipt</p>',
      },
    }),
  );
  const running = { status: 'running', total: 2, processed: 0, imported: 0 } as const;
  let progress: MailImportProgress | null = null;
  await page.route('**/api/accounts/demo/import', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ body: JSON.stringify(progress), contentType: 'application/json' });
    expect(route.request().postDataJSON()).toEqual({ messageIds: ['one', 'three'] });
    progress = running;
    return route.fulfill({ status: 202, json: progress });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#settings/dev');
  await expect(page.getByRole('tab', { name: 'DEV', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Mailbox', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText(/^Last synced /)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Errors', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(page.getByText('Synced · 2 new messages', { exact: true })).toBeVisible();
  const choose = page.getByRole('button', { name: 'Choose emails' });
  await choose.click();
  const dialog = page.getByRole('dialog', { name: 'Choose emails to import' });
  const importSelected = dialog.getByRole('button', { name: 'Import selected' });
  await expect(importSelected).toBeDisabled();
  await expect(dialog.getByRole('columnheader', { name: 'Received' })).toBeVisible();
  await expect(dialog.getByText('30 Nov · 11:51')).toBeVisible();
  await expect(dialog.getByText('ada@example.com')).toBeVisible();
  await expect(dialog.locator('img')).toHaveAttribute('src', '/icons/github.png');
  const longSubject = dialog.getByText(candidates[1].subject, { exact: true });
  await expect(longSubject).toHaveCSS('-webkit-line-clamp', '2');
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const mobileReceipt = dialog.getByRole('row', { name: /Travel receipt/ });
  await mobileReceipt.getByText('30 Nov · 11:51').click();
  await expect(mobileReceipt.getByRole('checkbox')).toBeChecked();
  await mobileReceipt.getByText('Ada', { exact: true }).click();
  await expect(mobileReceipt.getByRole('checkbox')).not.toBeChecked();
  const openMail = mobileReceipt.getByRole('button', { name: 'Open full mail' });
  await openMail.click();
  const fullMail = page.getByRole('dialog', { name: 'Full mail', exact: true });
  await expect(fullMail.frameLocator('iframe').getByText('Original travel receipt')).toBeVisible();
  await fullMail.getByRole('button', { name: 'Close dialog' }).click();
  await expect(openMail).toBeFocused();
  await expect(mobileReceipt.getByRole('checkbox')).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(choose).toBeFocused();
  await expect(page.locator('dialog.mail-import-dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await choose.click();
  const previous = dialog.getByRole('button', { name: 'Previous page' });
  const next = dialog.getByRole('button', { name: 'Next page' });
  const selectPage = dialog.getByRole('button', { name: 'Select all on page' });
  const deselectPage = dialog.getByRole('button', { name: 'Deselect page' });
  const receipt = dialog.getByRole('checkbox', { name: 'Select Travel receipt from Ada' });
  const lunch = dialog.getByRole('checkbox', { name: /^Select Lunch plans/ });
  const project = dialog.getByRole('checkbox', { name: 'Select Project update from Cam' });
  await expect(previous).toBeDisabled();
  await selectPage.click();
  await expect(receipt).toBeChecked();
  await expect(lunch).toBeChecked();
  await deselectPage.click();
  await expect(importSelected).toBeDisabled();
  await receipt.check();
  await next.click();
  await expect(dialog.getByRole('alert')).toHaveText('Could not load older emails.');
  await expect(receipt).toBeChecked();
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByText('Page 2', { exact: true })).toBeVisible();
  await expect(receipt).toHaveCount(0);
  await expect(next).toBeDisabled();
  await selectPage.click();
  await expect(project).toBeChecked();
  await previous.click();
  await expect(receipt).toBeChecked();
  await expect(lunch).not.toBeChecked();
  await next.click();
  await expect(project).toBeChecked();
  expect(olderPageRequests).toBe(2);
  await deselectPage.click();
  await expect(dialog.getByText('1 selected', { exact: true })).toBeVisible();
  await selectPage.click();
  await expect(dialog.getByText('2 selected')).toBeVisible();
  await importSelected.click();
  const bar = page.getByRole('progressbar', { name: 'Mail import progress' });
  await expect(bar).toHaveAttribute('value', '0');
  await expect(choose).toBeDisabled();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(bar).toHaveCount(0);
  progress = { ...running, processed: 1, imported: 1 };
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(bar).toHaveAttribute('value', '1');
  await expect(bar).toHaveAttribute('max', '2');
  await expect(page.getByText('1 of 2 processed')).toBeVisible();
  progress = { status: 'completed', total: 2, processed: 2, imported: 2 };
  await expect(page.getByText('2 emails imported', { exact: true })).toBeVisible();
  await expect(choose).toBeEnabled();
  await choose.click();
  await expect(dialog.getByText('Page 1', { exact: true })).toBeVisible();
  await expect(lunch).toBeVisible();
  await expect(receipt).toHaveCount(0);
  await expect(next).toBeDisabled();
});

test('the mailbox failure pop-up links to detailed errors and a manual retry can reopen it', async ({
  page,
}) => {
  const failure: MailboxError = {
    id: 21,
    operation: 'Sync mailbox',
    summary: 'Gmail couldn’t find a message Unmail tried to import.',
    detail: 'Requested entity was not found.',
    status: 404,
    request: 'GET https://gmail.googleapis.com/gmail/v1/users/me/messages/incoming',
    reference: 'Gmail message incoming',
    firstSeenAt: '2026-11-30T10:52:00Z',
    lastSeenAt: '2026-11-30T10:53:00Z',
    attempts: 2,
  };
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const data: Bootstrap = await response.json();
    data.account.demo = false;
    const { id, summary, lastSeenAt, attempts } = failure;
    data.mailboxError = { id, summary, lastSeenAt, attempts };
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/accounts/demo/errors', (route) => route.fulfill({ json: [failure] }));
  await page.route('**/api/accounts/demo/sync', (route) => {
    failure.attempts++;
    return route.fulfill({ status: 400, json: { error: failure.detail, mailboxErrorId: failure.id } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#overview');
  await expect(page.getByText(failure.summary, { exact: true })).toBeInViewport();
  await expect(page.getByText(failure.detail, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Review mail' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dismiss mailbox notification' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const seeMore = page.getByRole('button', { name: 'See more', exact: true });
  await expect(seeMore).toHaveCount(0);
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(page.getByText(failure.detail, { exact: true })).toHaveCount(0);
  await seeMore.click();
  await expect(page).toHaveURL(/#settings\/errors$/);
  const log = page.getByRole('tabpanel', { name: 'Errors', exact: true });
  await expect(log.getByRole('heading', { name: 'Error log' })).toBeVisible();
  for (const text of [failure.detail, failure.request!, '404', 'Sync mailbox']) {
    await expect(log.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(log.getByText('3 failed attempts', { exact: false })).toBeVisible();
  await expect(seeMore).toHaveCount(0);
});

test('Settings DEV reset clears local mail and classifications', async ({ page, request }, testInfo) => {
  await page.goto('/#mail');
  const before: Bootstrap = await (await request.get('/api/bootstrap')).json();
  expect(before.messages.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Manage accounts' }).click();
  const accounts = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Accounts' }) });
  await expect(accounts.getByRole('link', { name: 'Add Gmail account' })).toHaveAttribute(
    'href',
    '/api/auth/google',
  );
  await expect(accounts.getByRole('button', { name: 'Reset local mailbox' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'DEV', exact: true }).click();
  await expect(page).toHaveURL(/#settings\/dev$/);
  await expect(page.getByRole('tabpanel', { name: 'DEV' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('settings-dev-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('settings-dev-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Reset local mailbox', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Local mail and classifications cleared');
  const after: Bootstrap = await (await request.get('/api/bootstrap')).json();
  expect(after.messages).toEqual([]);
  expect(after.cases).toEqual([]);
  expect(after.associations).toEqual([]);
  expect(after.merges).toEqual([]);
  expect(after.accounts).toHaveLength(before.accounts.length);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'DEV', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'All mail', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Search all mail' })).toBeVisible();
  expect((await (await request.get('/api/bootstrap')).json()).messages).toEqual([]);
});
