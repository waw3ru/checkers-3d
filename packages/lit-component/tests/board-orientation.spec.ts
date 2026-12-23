import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __checkersReady?: boolean;
  }
}

test('keeps the board orientation fixed on the AI opponent turn', async ({ page }) => {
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

  const stayedInPlace = await page.evaluate(async () => {
    const game = document.querySelector('checkers-3d') as HTMLElement & {
      mode: 'human' | 'ai';
      updateComplete: Promise<unknown>;
      scene?: {
        camera: { position: { x: number; z: number } };
        setTurnPlayer: (player: 'white' | 'black') => Promise<void>;
      };
    };
    game.mode = 'ai';
    await game.updateComplete;

    const before = { ...game.scene!.camera.position };
    await game.scene!.setTurnPlayer('white');
    const after = game.scene!.camera.position;
    return before.x === after.x && before.z === after.z;
  });

  expect(stayedInPlace).toBe(true);
});
