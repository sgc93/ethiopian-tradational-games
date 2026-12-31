import { expect, test, type Page } from '@playwright/test';
import { GAME_URL, openEnglish, playToResult, startComputerGame } from './helpers';

// The machine theme is the same game in another make: one size is enough to show it loads its own
// files and plays a whole game.
/** What a round button's face is drawn with. */
const medalGround = (page: Page) => page.locator('.medal').first().evaluate((el) => getComputedStyle(el).backgroundImage);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one size is enough for the second theme');
});

test('the machine theme fetches its own files and plays a quick game to a result', async ({ page }) => {
  const plate = page.waitForResponse((r) => r.url().includes('/themes/mech/plate-color.webp') && r.ok(), { timeout: 60_000 });
  await openEnglish(page, `${GAME_URL}&theme=mech`);
  await plate;
  // The interface wears the theme too: its round buttons are drawn as the iris, not the brass bezel's picture.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mech');
  await expect.poll(() => medalGround(page)).not.toContain('url(');
  await startComputerGame(page, 'Quick game');
  await playToResult(page);
  await expect(page.locator('#result-title')).toHaveText(/won|draw/);
  const [a, b] = (await page.locator('.result-score').getAttribute('aria-label'))!.split('–').map((s) => Number(s.trim()));
  expect(a! + b!).toBe(48);
});

test('the carved board never fetches the machine theme', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/themes/')) fetched.push(r.url());
  });
  await openEnglish(page);
  // The carved interface is as it was: brass, from its picture.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'classic');
  expect(await medalGround(page)).toContain('bezel');
  await startComputerGame(page, 'Quick game');
  await page.waitForTimeout(1500);
  expect(fetched).toEqual([]);
});
