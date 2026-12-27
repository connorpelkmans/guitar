import { expect, test } from '@playwright/test';
import { autoPlay, dock, openWithSim, readKv, setMute } from './helpers';

test('clean chord passes after three strums', async ({ page }) => {
  await openWithSim(page, '/doctor/Em');
  await autoPlay(page);
  await expect(page.getByTestId('say')).toHaveText('Em is clean. Three in a row.', { timeout: 30_000 });
});

test('finds a muted G string in C, drills it, retests, and remembers it', async ({ page }) => {
  await openWithSim(page, '/doctor/C');
  await setMute(page, 'G');
  await page.keyboard.press('g');
  await expect(page.getByTestId('say')).toContainText('G string isn\'t ringing');
  await expect(page.getByTestId('say')).toContainText('pick one string at a time');
  await autoPlay(page);
  await expect(page.getByTestId('say')).toHaveText('Your G string isn\'t ringing.', { timeout: 60_000 });
  await autoPlay(page, false);
  await expect(page.getByText('Something to try')).toBeVisible();
  await expect(page.locator('.tip')).toContainText('Check whether your middle finger on the D string is leaning on it');
  await setMute(page, 'none');
  await page.keyboard.press('n');
  await autoPlay(page);
  await expect(page.getByTestId('say')).toHaveText('C is clean. Three in a row.', { timeout: 60_000 });
  const progress = await readKv<{ weakSpots: { chord: string; string: number }[]; chords: Record<string, { passes: number }> }>(page, 'progress:sim');
  expect(progress.weakSpots).toMatchObject([{ chord: 'C', string: 3 }]);
  expect(progress.chords.C.passes).toBe(1);
});

test('a due weak spot comes back on the home screen', async ({ page }) => {
  await openWithSim(page, '/', {
    'progress:sim': { items: {}, chords: { C: { strums: 9, passes: 1 } }, weakSpots: [{ chord: 'C', string: 3, fails: 2, streak: 0, lastFailed: '2026-01-01T00:00:00Z', due: '2026-01-02T00:00:00Z' }] },
  });
  await expect(page.getByText('Back for another look: the G string in C.')).toBeVisible();
  await page.getByRole('button', { name: /Check C again/ }).click();
  await expect(page.getByTestId('say')).toHaveText('Strum C once and let it ring.');
});

test('keyboard: pause, retry, another idea', async ({ page }) => {
  await openWithSim(page, '/doctor/G');
  await page.keyboard.press('p');
  await expect(page.getByTestId('say')).toHaveText('Paused.');
  await page.keyboard.press('g');
  await page.keyboard.press('p');
  await expect(page.getByTestId('say')).toHaveText('Strum G once and let it ring.');
  await expect(dock(page)).toBeVisible();
});
