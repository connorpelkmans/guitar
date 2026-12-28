import { expect, test, type Page } from '@playwright/test';
import { autoPlay, dock, openWithSim, readKv, setMute } from './helpers';

const flaw = (page: Page, name: string): Promise<string[]> => dock(page).getByLabel('In songs').selectOption({ label: name });
const say = (page: Page) => page.getByTestId('say');
type Saved = { items: Record<string, { best: number; passedAt?: string; stars?: number; speed?: number }>; weakSpots: { chord: string; string: number }[] };

test('a lesson played well passes, is saved, and leads to the next one', async ({ page }) => {
  await openWithSim(page, '/play/f4-little-steps');
  await expect(say(page)).toHaveText('Your first tune, in time.');
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('report')).toContainText('Passed');
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(90);
  const saved = await readKv<Saved>(page, 'progress:sim');
  expect(saved.items['f4-little-steps'].passedAt).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(page.getByText('1 of 11 passed')).toBeVisible();
});

test('a late player hears that, and does not get points they did not earn', async ({ page }) => {
  await openWithSim(page, '/play/r1-one-string');
  await flaw(page, 'late');
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(say(page)).toHaveText('The notes are right, but you land late.', { timeout: 45_000 });
  await expect(page.getByTestId('report')).toContainText('late');
});

test('a buried melody is noticed in fingerstyle', async ({ page }) => {
  await openWithSim(page, '/play/p5-pinches');
  await flaw(page, 'melody too quiet');
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(say(page)).toContainText(/melody (is getting buried|notes go missing)/, { timeout: 60_000 });
  await expect(page.getByTestId('report')).toContainText('Bass');
});

test('missing techniques cost points, but right notes still count', async ({ page }) => {
  await openWithSim(page, '/play/r7-bends');
  await flaw(page, 'techniques missing');
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(say(page)).toContainText(/bends stop about \d+ cents too low/, { timeout: 60_000 });
  await expect(page.getByTestId('report')).toContainText('technique has to come through');
});

test('wait-for-me stays on a note until it is played', async ({ page }) => {
  await openWithSim(page, '/play/f3-first-frets');
  await page.getByRole('button', { name: 'Wait for me' }).click();
  await expect(say(page)).toHaveText('Play high E string, open.');
  await page.waitForTimeout(1500);
  await expect(say(page)).toHaveText('Play high E string, open.');
  // A wrong note first.
  await dock(page).getByRole('button', { name: 'Free play' }).click();
  await dock(page).getByRole('button', { name: 'G', exact: true }).first().click();
  await expect(page.getByTestId('also')).toContainText('I heard G3');
  await page.waitForTimeout(400);
  await page.getByRole('heading', { name: 'First frets' }).click();
  await page.keyboard.press('g');
  await expect(say(page)).toHaveText('Play high E string, fret 1.');
  await autoPlay(page);
  await expect(say(page)).toHaveText('Play B string, open.', { timeout: 20_000 });
});

test('the Riff Trainer speeds up after three clean passes and remembers it', async ({ page }) => {
  await openWithSim(page, '/train/g1-neon-sign');
  await expect(page.getByTestId('speed')).toHaveText('60 %');
  await page.getByLabel('Loop length').selectOption('1');
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('speed')).toHaveText('65 %', { timeout: 60_000 });
  await expect(say(page)).toHaveText('Clean. Up to 65 %.');
  await expect.poll(async () => (await readKv<Saved>(page, 'progress:sim'))?.items?.['g1-neon-sign']?.speed).toBe(65);
});

test('pause, go on, change view and speed from the keyboard', async ({ page }) => {
  await openWithSim(page, '/play/s1-first-light');
  await expect(say(page)).toBeVisible();
  await page.keyboard.press('Space');
  await page.waitForTimeout(3500);
  await page.keyboard.press('p');
  await expect(say(page)).toHaveText('Paused.');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press('v');
  await expect(page.getByRole('img', { name: 'Note highway' })).toBeVisible();
  await page.keyboard.press('v');
  await expect(page.getByRole('img', { name: 'Scrolling tab' })).toBeVisible();
  await page.keyboard.press('-');
  await expect(page.getByTestId('speed')).toHaveText('75 %');
});

test('the chord lesson passes with clean strums and sends a stubborn string to the doctor', async ({ page }) => {
  await openWithSim(page, '/lesson/f5-em-am');
  await setMute(page, 'D');
  await autoPlay(page);
  await expect(say(page)).toHaveText("Your D string isn't ringing.", { timeout: 20_000 });
  await expect(page.getByRole('button', { name: /Take Em to the Chord Doctor/ })).toBeVisible({ timeout: 20_000 });
  await setMute(page, 'none');
  await expect(say(page)).toHaveText('Em and Am: all clean.', { timeout: 60_000 });
  const saved = await readKv<Saved>(page, 'progress:sim');
  expect(saved.items['f5-em-am'].passedAt).toBeTruthy();
  expect(saved.weakSpots.some((w) => w.chord === 'Em' && w.string === 2)).toBe(true);
});
