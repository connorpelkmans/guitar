import { expect, test, type Page } from '@playwright/test';
import { autoPlay, openWithSim, readKv } from './helpers';

/** Test machines have no graphics card; the stage would hide. This makes it draw anyway, a few pictures a second. */
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
const force = async (page: Page): Promise<void> => void (await page.addInitScript(() => localStorage.setItem('fretcoach-stage-force', '2')));

const stage = (page: Page) => page.getByTestId('band-stage');
const picture = (page: Page): Promise<Buffer> => stage(page).locator('canvas').screenshot();

/**
 * Plays the piece to its end and returns what the report says. Played without mistakes, so that a single note lost to the
 * stage would show. With mistakes, one or two borderline notes come out differently from visit to visit, stage or not.
 */
async function result(page: Page): Promise<{ score: string; tally: string }> {
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1700);
  return { score: await page.getByTestId('score').innerText(), tally: await page.getByTestId('report').locator('.num').innerText() };
}

test('the band plays above the tab, can be switched off, and changes nothing about the score', async ({ page }) => {
  await force(page);
  await openWithSim(page, '/play/g1-neon-sign');
  await expect(stage(page)).toHaveAttribute('data-state', 'on', { timeout: 90_000 });

  // Above the tab, and everything still fits on the screen.
  const band = (await stage(page).boundingBox())!;
  const tab = (await page.locator('.playarea .stage').boundingBox())!;
  expect(band.y + band.height).toBeLessThanOrEqual(tab.y);
  expect(band.height).toBeGreaterThan(90);
  await expect(page.getByRole('button', { name: 'Play Space' })).toBeInViewport();

  const seen: Buffer[] = [];
  const watch = (async () => {
    await expect(page.locator('main.focus')).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(2500);
      seen.push(await picture(page));
      expect((await page.locator('.playarea .stage').boundingBox())!.height).toBeGreaterThan(220);
      await expect(page.getByRole('button', { name: 'Pause Space' })).toBeInViewport();
    }
  })();
  const withBand = await result(page);
  await watch;
  expect(seen[0].equals(seen[1]) || seen[1].equals(seen[2])).toBe(false);

  await page.keyboard.press('s');
  await expect(stage(page)).toHaveCount(0);
  expect((await readKv<{ stage: { on: boolean } }>(page, 'settings')).stage.on).toBe(false);
  await page.reload();
  await page.locator('.brand').click();
  await page.evaluate(() => (location.hash = '/play/g1-neon-sign'));
  await expect(page.getByRole('button', { name: 'Stage Off' })).toBeVisible();
  await expect(stage(page)).toHaveCount(0);
  const without = await result(page);
  expect(without).toEqual(withBand);
  expect(withBand.tally).toBe('40 Hit');
});

test('without a graphics card the stage steps aside and says so', async ({ page }) => {
  await openWithSim(page, '/play/s8-static');
  await expect(page.getByText(/^The stage is hidden/)).toBeVisible({ timeout: 30_000 });
  await expect(stage(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play Space' })).toBeInViewport();
});

test('lessons keep the whole screen for the tab', async ({ page }) => {
  await force(page);
  await openWithSim(page, '/play/f4-little-steps');
  await expect(page.locator('.playarea .stage')).toBeVisible();
  await expect(stage(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Stage/ })).toHaveCount(0);
});

test('a guitar is chosen, painted, turned and kept', async ({ page }) => {
  await openWithSim(page);
  await page.getByRole('button', { name: 'Guitars', exact: true }).click();
  const table = page.getByTestId('turntable');
  await expect(table).toHaveAttribute('data-frames', /\d+/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Ranger' }).click();
  await expect(page.getByRole('heading', { name: 'Ranger' })).toBeVisible();
  await page.getByRole('button', { name: 'Copper' }).click();
  await page.getByRole('button', { name: 'Gold', exact: true }).click();
  await page.getByRole('button', { name: 'Mara' }).click();
  await expect(table).toHaveAttribute('aria-label', /Ranger in .*Copper/);
  await page.waitForTimeout(2500);
  const front = await table.screenshot();
  await page.keyboard.press('t');
  await page.waitForTimeout(3000);
  expect((await table.screenshot()).equals(front)).toBe(false);
  const { stage: saved } = await readKv<{ stage: { you: string; guitar: Record<string, string> } }>(page, 'settings');
  expect(saved).toMatchObject({ you: 'mara', guitar: { model: 'ranger', paint: 'copper', hardware: 'gold' } });
  // Everything also works from the keyboard.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('heading', { name: 'Regent' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  expect((await readKv<{ stage: { guitar: Record<string, string> } }>(page, 'settings')).stage.guitar).toMatchObject({ model: 'regent', paint: 'honeyburst' });
});
