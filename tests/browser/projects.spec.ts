import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { createApp } from '../../server/app';
import { Gmail } from '../../server/providers/gmail';
import { seedDemo } from '../../server/seed';
import { SyncService } from '../../server/services/sync';
import { Store } from '../../server/store';
import type { Bootstrap } from '../../shared/types';

const test = base.extend<{ mailboxUrl: string }>({
  mailboxUrl: [
    async ({ page }, use) => {
      const directory = mkdtempSync(join(tmpdir(), 'unmail-project-browser-'));
      const store = new Store(directory);
      seedDemo(store);
      const gmail = new Gmail(store);
      const server = createApp(store, gmail, new SyncService(store, gmail)).listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      try {
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('The test mailbox did not start.');
        const origin = `http://127.0.0.1:${address.port}`;
        await page.route('**/api/**', async (route) => {
          const request = route.request();
          const url = new URL(request.url());
          const headers = request.headers();
          delete headers.origin;
          const response = await route.fetch({ url: `${origin}${url.pathname}${url.search}`, headers });
          await route.fulfill({ response });
        });
        await use(origin);
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
        store.close();
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { auto: true },
  ],
});

test('project Overview manages mail and controls its Outreach page', async ({ page }) => {
  await page.goto('/#projects');
  await expect(page.locator('.app')).toHaveAttribute('data-page', 'overview');
  const sidebar = page.getByRole('navigation', { name: 'Main navigation' });
  await sidebar.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Job applications');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Job applications' })).toBeVisible();
  await expect(page).toHaveURL(/#projects\/[^/]+\/overview$/);
  const projectPages = page.getByRole('navigation', { name: 'Project pages' });
  const outreach = projectPages.getByRole('link', { name: 'Outreach' });
  const overviewUrl = page.url();
  await expect(outreach).toHaveCount(0);
  await expect(page.locator('main header').getByRole('link', { name: 'Projects', exact: true })).toHaveCount(
    0,
  );
  await expect(sidebar.getByRole('button', { name: 'Projects', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add mail' }).click();
  await page.getByRole('textbox', { name: 'Search mail' }).fill('Application: Northstar');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Application: Northstar/ })
    .click();
  const mail = page.getByRole('region', { name: 'Mail', exact: true });
  await expect(mail.getByRole('button', { name: /Application: Northstar/ })).toBeVisible();
  await page.getByRole('button', { name: 'Rename project' }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Northstar search');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('heading', { name: 'Northstar search' })).toBeVisible();

  const projectShortcut = sidebar.getByRole('button', { name: 'Northstar search' });
  await expect(projectShortcut).toHaveAttribute('aria-current', 'location');
  await sidebar.getByRole('button', { name: 'Collapse projects' }).press('Enter');
  const expandProjects = sidebar.getByRole('button', { name: 'Expand projects' });
  await expect(expandProjects).toBeFocused();
  await expect(expandProjects).toHaveAttribute('aria-expanded', 'false');
  await expect(projectShortcut).toHaveCount(0);
  await sidebar.getByRole('button', { name: 'Overview', exact: true }).click();
  await expandProjects.click();
  await projectShortcut.click();
  await expect(page).toHaveURL(overviewUrl);
  await page.getByRole('button', { name: 'Enable Outreach' }).click();
  await outreach.click();
  await expect(page).toHaveURL(/\/outreach$/);
  await expect(page.getByRole('heading', { name: 'Outreach', level: 1 })).toBeVisible();
  await expect(mail).toHaveCount(0);
  await page.reload();
  await expect(outreach).toHaveAttribute('aria-current', 'page');
  await projectPages.getByRole('link', { name: 'Overview' }).click();
  await page.getByRole('button', { name: 'Disable Outreach' }).click();
  await expect(outreach).toHaveCount(0);
  await page.goto(overviewUrl.replace('/overview', '/outreach'));
  await expect(page.getByRole('heading', { name: 'Northstar search', level: 1 })).toBeVisible();
  await mail.getByRole('button', { name: /Application: Northstar/ }).click();
  await expect(page).toHaveURL(/#tracking\//);
  const tracking = page.locator('.tracking-row').filter({ hasText: 'Application: Northstar' });
  await expect(tracking.getByText('Northstar search', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Case actions' }).click();
  await page.getByRole('menuitem', { name: 'Manage projects' }).click();
  const checkbox = page.getByRole('checkbox', { name: 'Northstar search' });
  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
  await expect(tracking.getByText('Northstar search', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar.getByRole('button', { name: 'Collapse projects' })).toHaveCount(0);
  await sidebar.getByRole('button', { name: 'Browse projects' }).click();
  await expect(page).toHaveURL(/#tracking\//);
  await page
    .getByRole('dialog', { name: 'Projects' })
    .getByRole('button', { name: 'Northstar search' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Projects' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Northstar search' })).toBeVisible();
  await expect(page.getByText('No mail in this project.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Connect Gmail to use Drive' })).toBeVisible();
  const projectPanel = page.locator('main .workspace-surface');
  expect(await projectPanel.evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(
    await projectPanel.evaluate((panel) => panel.clientWidth),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Enable Outreach' }).click();
  await outreach.focus();
  await expect(outreach).toBeFocused();
  await outreach.press('Enter');
  await expect(page.getByRole('heading', { name: 'Outreach', level: 1 })).toBeVisible();
  expect(await page.locator('main').evaluate((main) => main.scrollWidth)).toBeLessThanOrEqual(
    await page.locator('main').evaluate((main) => main.clientWidth),
  );
});

test('a Drive file linked from the Overview is available in reply drafts', async ({ page, mailboxUrl }) => {
  const projectId = '00000000-0000-4000-8000-000000000001';
  const link = 'https://docs.google.com/document/d/cover/view';
  let attachedToProject = false;
  let caseId = '';
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch({ url: `${mailboxUrl}/api/bootstrap` });
    const data: Bootstrap = await response.json();
    const item = data.cases.find(({ category }) => category === 'conversations');
    if (!item) throw new Error('A conversation is required for this test.');
    caseId = item.id;
    data.account = { ...data.account, demo: false, driveConnected: true };
    data.projects = [
      {
        id: projectId,
        name: 'Résumé files',
        accountId: data.account.id,
        folders: [{ id: 'root', name: 'Application materials' }],
        files: attachedToProject ? [{ id: 'cover', name: 'Cover letter', attachable: true }] : [],
        threadIds: [],
      },
    ];
    await route.fulfill({ json: data });
  });
  await page.route(`**/projects/${projectId}/drive-links`, async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ link });
    attachedToProject = true;
    await route.fulfill({ json: {} });
  });
  await page.route(`**/projects/${projectId}/folders/root/files*`, (route) =>
    route.fulfill({
      json: { entries: [{ id: 'resume', name: 'Résumé.pdf', folder: false, attachable: true }] },
    }),
  );
  await page.goto(`/#projects/${projectId}/overview`);
  const files = page.getByRole('region', { name: 'Drive files' });
  await files.getByRole('button', { name: 'Add Drive link' }).click();
  await page.getByRole('textbox', { name: 'Google Drive file or folder link' }).fill(link);
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await expect(files.getByRole('link', { name: 'Cover letter' })).toHaveAttribute(
    'href',
    'https://drive.google.com/open?id=cover',
  );
  await files.getByRole('button', { name: 'Application materials', exact: true }).click();
  await expect(files.getByRole('link', { name: 'Open Résumé.pdf in Drive' })).toBeVisible();
  await page.goto(`/#conversations/${caseId}`);
  await page.getByRole('button', { name: 'Attach from project files' }).click();
  const cover = page.getByRole('button', { name: 'Attach Cover letter' });
  await cover.click();
  await expect(cover).toBeDisabled();
  await page.getByRole('button', { name: 'Application materials' }).click();
  await page.getByRole('button', { name: 'Attach Résumé.pdf' }).click();
  await expect(page.getByRole('button', { name: 'Attach Résumé.pdf' })).toBeDisabled();
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Draft attachments' })).toContainText('Résumé.pdf');
  await page.reload();
  await expect(page.getByRole('list', { name: 'Draft attachments' })).toContainText('Résumé.pdf');
  await expect(page.getByRole('list', { name: 'Draft attachments' })).toContainText('Cover letter');
  await page.getByRole('button', { name: 'Remove Résumé.pdf from draft' }).click();
  await expect(page.getByRole('button', { name: 'Remove Résumé.pdf from draft' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Cover letter from draft' }).click();
  await expect(page.getByRole('list', { name: 'Draft attachments' })).toHaveCount(0);
});
