import { expect, test } from '@playwright/test';
import type { Bootstrap, ClassificationPreview } from '../../shared/types';

test('all mail combines filters, sorts, and collapsible groups', async ({ page }) => {
  await page.route('**/api/bootstrap?*', async (route) => {
    const response = await route.fetch();
    const data: Bootstrap = await response.json();
    const baseCase = data.cases[0];
    const baseMail = data.messages[0];
    data.cases = [
      { ...baseCase, id: 'one', category: 'tasks', status: 'open' },
      { ...baseCase, id: 'two', category: 'updates', status: 'uncertain' },
      { ...baseCase, id: 'three', category: 'updates', status: 'seen' },
    ];
    data.messages = [
      {
        ...baseMail,
        id: 'one',
        threadId: 'one',
        from: 'Zoe',
        fromEmail: 'zoe@example.com',
        subject: 'First',
        receivedAt: '2021-01-02T12:00:00Z',
        outgoing: false,
        attachments: [{ id: 'file', name: 'file.txt', size: 1, mimeType: 'text/plain' }],
      },
      {
        ...baseMail,
        id: 'two',
        threadId: 'two',
        from: 'Amy',
        fromEmail: 'amy@example.com',
        subject: 'Second',
        receivedAt: '2021-02-02T12:00:00Z',
        outgoing: true,
        attachments: [],
      },
      {
        ...baseMail,
        id: 'three',
        threadId: 'three',
        from: 'Bob',
        fromEmail: 'bob@example.com',
        subject: 'Third',
        receivedAt: '2020-01-02T12:00:00Z',
        outgoing: false,
        attachments: [],
      },
    ];
    data.associations = data.cases.map((item) => ({ threadId: item.id, caseId: item.id }));
    await route.fulfill({ response, json: data });
  });
  await page.goto('/#mail');
  await expect(page.getByText('3 messages', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Has attachments')).toHaveCount(1);
  await page.getByText('Filter, sort & group').click();
  await page.getByLabel('Filter by attachment').selectOption('yes');
  await page.getByLabel('Filter by sender').fill('zoe@example');
  await expect(page.getByText('1 message', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /First/ })).toBeVisible();
  await page.getByLabel('Filter by direction').selectOption('sent');
  await expect(page.getByText('No matching mail')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByText('Categories', { exact: true }).click();
  await page.getByLabel('Tasks', { exact: true }).check();
  await page.getByLabel('Needs a category', { exact: true }).check();
  await expect(page.getByText('2 messages', { exact: true })).toBeVisible();
  await page.getByLabel('Group mail').selectOption('category');
  const group = page.getByRole('button', { name: 'Needs a category (1)' });
  await expect(group).toBeVisible();
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: /Second/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Group mail').selectOption('none');
  await page.getByLabel('Filter by date').selectOption('custom');
  await page.getByLabel('From date').fill('2021-01-01');
  await page.getByLabel('To date').fill('2021-01-31');
  await expect(page.getByText('1 message', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /First/ })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Sort mail').selectOption('sender-asc');
  await expect(page.locator('.mail-list tbody tr').first()).toContainText('Second');
  await page.getByLabel('Group mail').selectOption('date');
  await expect(page.getByRole('button', { name: 'February 2021 (1)' })).toBeVisible();
});

test('an original email can be previewed without applying its suggested category', async ({ page }) => {
  const subject = 'Update your payment method';
  const result: ClassificationPreview = {
    subject,
    firstPass: {
      category: 'unimportant',
      categoryProbability: 0.99,
      categoryScores: { unimportant: 0.99, tasks: 0.01 },
      reply: 0.01,
      action: 0.02,
      information: 0.03,
    },
    usedExtractionModel: false,
    suggestedCategory: 'unimportant',
    confidence: 0.99,
    resultingCategory: 'unimportant',
    needsReview: false,
    wouldArchive: true,
  };
  await page.route('**/api/cases/payment/classification-preview', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ messageId: 'payment-m0' });
    await route.fulfill({ json: result });
  });
  await page.goto('/#mail');
  const category = page.getByLabel(`Category for ${subject}`);
  const savedCategory = await category.inputValue();
  await page.getByRole('button', { name: new RegExp(subject) }).click();
  const original = page.getByRole('dialog', { name: 'Original emails' });
  await original.getByRole('button', { name: 'Try on this email' }).click();
  const preview = page.getByRole('dialog', { name: 'Classification preview' });
  await preview.getByRole('button', { name: 'Run classification' }).click();
  await expect(preview.getByText('Would archive inbox mail')).toBeVisible();
  await preview.getByText('All Jev category scores').click();
  await expect(preview.getByText('99%', { exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'Close dialog' }).click();
  await expect(original).toBeVisible();
  await original.getByRole('button', { name: 'Close dialog' }).click();
  await expect(category).toHaveValue(savedCategory);
});
