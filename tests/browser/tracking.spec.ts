import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { seedDemo } from '../../server/seed';
import { Store } from '../../server/store';
import type { Bootstrap } from '../../shared/types';

let mailbox: Bootstrap;
test.beforeAll(() => {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-tracking-fixture-'));
  const store = new Store(directory);
  seedDemo(store);
  mailbox = {
    account: store.account('demo')!,
    accounts: store.accounts(),
    cases: store.cases('demo'),
    messages: store.messages('demo'),
    associations: store.associations('demo'),
    merges: [],
    projects: [],
    config: { google: false, openrouter: false, development: false },
  };
  store.close();
  rmSync(directory, { recursive: true });
});
test.beforeEach(async ({ page }) => {
  await page.route('**/api/bootstrap?*', (route) => route.fulfill({ json: mailbox }));
});

test('tracking distinguishes the latest known update from a pickup-ready item', async ({
  page,
}, testInfo) => {
  await page.goto('/#overview');
  const deliveries = page.locator('.deliveries');
  const pickup = deliveries.getByRole('button', { name: /Sony WH-1000XM5/ });
  const shipping = deliveries.getByRole('button', { name: /Desk chair/ });
  const review = deliveries.getByRole('button', { name: /Application: Northstar/ });
  const processing = deliveries.getByRole('button', { name: /Refund: Readwise/ });

  await expect(pickup.getByText('Ready for pickup', { exact: true })).toBeVisible();
  await expect(pickup.locator('.stage-track i:not(.reached)')).toHaveCount(0);
  for (const [row, icon] of [
    [pickup, 'img[src$="/pin.svg"]'],
    [shipping, 'img[src$="/truck.svg"]'],
    [review, 'img[src$="/review.svg"]'],
    [processing, '.lucide-loader-circle'],
  ] as const) {
    await expect(row.locator(`.delivery-meta small ${icon}`)).toBeVisible();
  }
  for (const row of [shipping, review, processing]) {
    await expect(row.locator('.stage-track .current')).toHaveCount(1);
    await expect(row.locator('.stage-track i:last-child')).not.toHaveClass(/reached|current/);
  }
  for (const width of [1440, 1000, 390]) {
    await page.setViewportSize({ width, height: 960 });
    const bounds = await deliveries.locator('.stage-track').evaluateAll((bars) =>
      bars.map((bar) => {
        const rect = bar.getBoundingClientRect();
        const button = bar.closest('button')!;
        const row = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        return {
          left: rect.left,
          right: rect.right,
          expectedLeft: row.left + Number.parseFloat(style.paddingLeft),
          expectedRight: row.right - Number.parseFloat(style.paddingRight),
        };
      }),
    );
    for (const bar of bounds) {
      expect(bar.left).toBeCloseTo(bounds[0].left, 1);
      expect(bar.right).toBeCloseTo(bounds[0].right, 1);
      expect(bar.left).toBeCloseTo(bar.expectedLeft, 1);
      expect(bar.right).toBeCloseTo(bar.expectedRight, 1);
    }
    await expect(deliveries.locator('.delivery-meta small :is(img, svg)')).toHaveCount(4);
    await expect(deliveries.getByText('Ongoing', { exact: true })).toHaveCount(0);
    await expect(deliveries.getByText('Ready to collect', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`tracking-overview-${width}.png`) });
  }
  await shipping.click();
  await expect(page).toHaveURL(/#tracking\/chair$/);
  await expect(page.locator('.tracking-row.selected .tracking-icon .lucide-truck')).toBeVisible();
  await expect(page.locator('.tracking-row.selected .tracking-status')).toHaveText('In transit');
});

test('an unlisted current stage stays ongoing without inventing future milestones', async ({ page }) => {
  await page.route('**/api/bootstrap?*', (route) => {
    const bootstrap = structuredClone(mailbox);
    const chair = bootstrap.cases.find((item) => item.id === 'chair')!;
    chair.tracking = { stage: 'Customs clearance', stages: [], event: 'Awaiting customs clearance.' };
    return route.fulfill({ json: bootstrap });
  });
  await page.goto('/#overview');
  const row = page.locator('.deliveries').getByRole('button', { name: /Desk chair/ });
  await expect(row.getByText('Customs clearance', { exact: true })).toBeVisible();
  await expect(row.locator('.stage-track .current')).toHaveCount(1);
  await expect(row.locator('.stage-track .reached')).toHaveCount(0);
  await expect(row.locator('.stage-track i:last-child')).not.toHaveClass(/reached|current/);
});
