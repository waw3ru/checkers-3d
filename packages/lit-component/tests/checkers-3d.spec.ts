import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __checkersReady?: boolean;
    __flyingKingsChanged?: boolean;
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener(
      'component-ready',
      () => {
        window.__checkersReady = true;
      },
      { once: true },
    );
  });
  await page.goto('/');
  await expect(page.locator('checkers-3d')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__checkersReady)).toBe(true);
});

test('starts the Lit game and exposes the default classic rules', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Open game panel' })).toBeVisible();
  await expect(page.locator('checkers-3d canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Open game panel' }).click();
  await page.getByRole('tab', { name: /Settings/ }).click();

  await expect(page.getByRole('button', { name: /Classic American/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('checkbox', { name: /Can kings fly/ })).not.toBeChecked();
});

test('emits updated rules when a player enables flying kings', async ({ page }) => {
  await page.evaluate(() => {
    const game = document.querySelector('checkers-3d');
    game?.addEventListener(
      'settings-change',
      (event) => {
        const settings = (event as CustomEvent<{ settings: { rules: { flyingKings: boolean } } }>).detail
          .settings;
        window.__flyingKingsChanged = settings.rules.flyingKings;
      },
      { once: true },
    );
  });

  await page.getByRole('button', { name: 'Open game panel' }).click();
  await page.getByRole('tab', { name: /Settings/ }).click();
  await page.locator('label.rule-row').filter({ hasText: 'Can kings fly?' }).click();

  await expect(page.getByRole('checkbox', { name: /Can kings fly/ })).toBeChecked();
  await expect.poll(() => page.evaluate(() => window.__flyingKingsChanged)).toBe(true);
  await expect(page.getByRole('button', { name: /Classic American/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});
