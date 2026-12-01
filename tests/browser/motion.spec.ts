import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Locator, test } from '@playwright/test';
import { seedDemo } from '../../server/seed';
import { Store } from '../../server/store';
import type { Bootstrap } from '../../shared/types';

declare global {
  interface Window {
    sectionAnimations: Animation[];
  }
}

let mailbox: Bootstrap;
test.beforeAll(() => {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-motion-fixture-'));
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
  await page.addInitScript(() => {
    const animations: Animation[] = [];
    window.sectionAnimations = animations;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (this.tagName === 'MAIN') animations.push(animation);
      return animation;
    };
  });
});

for (const width of [1440, 390]) {
  test(`section switches settle immediately without moving the sidebar at ${width}px`, async ({ page }) => {
    const navigation = page.getByRole('navigation', { name: 'Main navigation' });
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/#overview');
    await expect(page.locator('main')).toBeVisible();
    const sidebar = await page.locator('.sidebar').boundingBox();
    expect(await page.evaluate(() => window.sectionAnimations.length)).toBe(0);

    await navigation.getByRole('button', { name: /^Updates/ }).click();
    await expect(page.locator('.app')).toHaveAttribute('data-page', 'updates');
    await expect(navigation.getByRole('button', { name: /^Updates/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.evaluate(() => {
      const animation = window.sectionAnimations[0];
      animation.pause();
      animation.currentTime = 20;
    });
    await navigation.getByRole('button', { name: /^Conversations/ }).click();
    await navigation.getByRole('button', { name: /^Tasks/ }).click();
    await expect(page.locator('.app')).toHaveAttribute('data-page', 'tasks');
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
    expect(await page.locator('.sidebar').boundingBox()).toEqual(sidebar);
    expect(
      await page.evaluate(() => {
        const animations = window.sectionAnimations;
        return {
          count: animations.length,
          cancelled: animations.slice(0, -1).every((a) => a.playState === 'idle'),
        };
      }),
    ).toEqual({ count: 3, cancelled: true });

    await navigation.getByRole('button', { name: /^Tasks/ }).click();
    await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(await page.evaluate(() => window.sectionAnimations.length)).toBe(3);
    await page.evaluate(() => window.sectionAnimations.at(-1)!.finished);
    expect(await page.locator('main').evaluate((element) => element.getAnimations().length)).toBe(0);
  });
}

async function expectIndicatorAligned(tabs: Locator) {
  await expect
    .poll(() =>
      tabs.evaluate((element) => {
        const active = element.querySelector('[aria-selected="true"]')!.getBoundingClientRect();
        const indicator = element.querySelector('.tab-indicator')!.getBoundingClientRect();
        return Math.max(
          Math.abs(active.left - indicator.left),
          Math.abs(active.bottom - indicator.bottom),
          Math.abs(active.width - indicator.width),
        );
      }),
    )
    .toBeLessThan(1);
}

for (const width of [1440, 390]) {
  test(`tab indicators follow selection and resizing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/#conversations');
    const tabs = page.locator('.conversation-list .tabs');
    await expect(tabs).toBeVisible();
    await expectIndicatorAligned(tabs);
    await tabs.getByRole('tab', { name: /^Waiting/ }).click();
    await expect(tabs.getByRole('tab', { name: /^Waiting/ })).toHaveAttribute('aria-selected', 'true');
    await expectIndicatorAligned(tabs);
    await tabs.getByRole('tab', { name: /^All/ }).click();
    await tabs.getByRole('tab', { name: /^To reply/ }).click();
    await expectIndicatorAligned(tabs);
    await page.setViewportSize({ width: width - 40, height: 960 });
    await expectIndicatorAligned(tabs);
    if (width === 390) {
      await tabs.evaluate((element: HTMLElement) => {
        element.style.width = '110px';
      });
      await tabs.getByRole('tab', { name: /^Waiting/ }).click();
      await expectIndicatorAligned(tabs);
      expect(
        await tabs.evaluate((element) => {
          const buttons = element.querySelectorAll('button');
          return buttons[2].getBoundingClientRect().top > buttons[0].getBoundingClientRect().top;
        }),
      ).toBe(true);
    }
  });
}

test('notification expiry disables its controls before the exit and does not replay on navigation', async ({
  page,
}) => {
  const now = new Date('2026-11-30T12:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  await page.goto('/?error=Notification+motion#overview');
  const toast = page.locator('.toast').filter({ hasText: 'Notification motion' });
  await expect(toast).toBeVisible();
  await page.clock.runFor(200);
  await toast.evaluate((element) => {
    for (const animation of element.getAnimations()) animation.finish();
  });
  await page.evaluate(() => {
    location.hash = 'tasks';
  });
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
  expect(await toast.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.clock.runFor(9800);
  await expect(toast).toHaveAttribute('inert');
  await expect(toast).toHaveAttribute('aria-hidden', 'true');
  await page.clock.runFor(100);
  await expect(toast).toHaveCount(0);
});

test('menus stay usable when an exit is interrupted and restore keyboard focus', async ({ page }) => {
  await page.goto('/#conversations/sarah');
  const trigger = page.getByRole('button', { name: 'Filter conversations' });
  const input = page.getByPlaceholder('Find a conversation…');
  await trigger.click();
  await input.focus();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await input.fill('Sarah');
  await expect(page.locator('.conversation-row')).toHaveCount(1);
  await input.evaluate(async (element) => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(requestAnimationFrame);
    element.closest('.popover-wrap')!.querySelector('button')!.click();
    await new Promise((resolve) => setTimeout(resolve, 180));
  });
  await expect(input).toBeEditable();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(input).toHaveCount(0);
});

test('dialog dismissal releases focus immediately without stealing it after its exit', async ({ page }) => {
  await page.goto('/#overview');
  const trigger = page.getByRole('button', { name: 'Manage accounts' });
  await trigger.click();
  await expect(page.getByRole('dialog', { name: 'Accounts' })).toBeVisible();
  const stillOpen = await page
    .getByRole('button', { name: 'Close dialog' })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      return button.closest('dialog')!.open;
    });
  expect(stillOpen).toBe(false);
  await expect(trigger).toBeFocused();
  const search = page.getByRole('textbox', { name: 'Search messages and cases' });
  await search.focus();
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(search).toBeFocused();

  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('dialog')).toHaveCount(0);
});

for (const width of [1440, 1000]) {
  test(`context motion only plays on toggles and tolerates reversal at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.addInitScript(() => {
      document.addEventListener('transitionrun', (event) => {
        if ((event.target as Element).classList.contains('conversation-context')) {
          document.documentElement.dataset.contextMoved = 'true';
        }
      });
    });
    await page.goto('/#conversations/sarah');
    const trigger = page.getByRole('button', { name: 'Toggle context' });
    const panel = page.getByRole('complementary', { name: 'Conversation context' });
    await expect(trigger).toBeVisible();
    expect(await page.locator('html').getAttribute('data-context-moved')).toBeNull();
    if (width <= 1250) await trigger.click();
    await expect(panel).toBeVisible();
    await trigger.evaluate(async (button: HTMLButtonElement) => {
      button.click();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-context-moved', 'true');
    await page.locator('html').evaluate((element) => {
      delete element.dataset.contextMoved;
    });
    await page.locator('.conversation-row:not(.selected)').first().click();
    await expect(panel).toBeVisible();
    expect(await page.locator('html').getAttribute('data-context-moved')).toBeNull();
    await (width <= 1250 ? page.getByRole('button', { name: 'Close context' }) : trigger).click();
    await expect(page.locator('.conversation-context')).toHaveCount(0);
  });
}

test('reduced motion keeps state changes immediate', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#conversations/sarah');
  await page.getByRole('button', { name: 'Text size', exact: true }).click();
  const menu = page.locator('.composer-tools .popover');
  expect(await menu.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.getByRole('button', { name: 'Default', exact: true }).click();
  await expect(menu).toHaveCount(0);

  const context = page.getByRole('button', { name: 'Toggle context' });
  await context.click();
  await expect(page.locator('.conversation-context')).toHaveCount(0);
  await context.click();
  expect(
    await page.locator('.conversation-context').evaluate((element) => element.getAnimations().length),
  ).toBe(0);

  await page.getByRole('button', { name: 'Manage accounts' }).click();
  expect(await page.getByRole('dialog').evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);

  const tabs = page.locator('.conversation-list .tabs');
  await tabs.getByRole('tab', { name: /^Waiting/ }).click();
  await expectIndicatorAligned(tabs);
  expect(await tabs.locator('.tab-indicator').evaluate((element) => element.getAnimations().length)).toBe(0);

  await page.goto('/?error=Reduced+motion#overview');
  const toast = page.locator('.toast').filter({ hasText: 'Reduced motion' });
  await expect(toast).toBeVisible();
  expect(await toast.evaluate((element) => element.getAnimations().length)).toBe(0);
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: /^Updates/ })
    .click();
  await expect(page.locator('.app')).toHaveAttribute('data-page', 'updates');
  expect(await page.evaluate(() => window.sectionAnimations.length)).toBe(0);
});
