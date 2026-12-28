import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import type { OwnPreset, Rig } from '../src/audio/rig/state';
import { makeGuitar, renderGuitar } from '../src/engine/sim/guitar';
import { encodeWav } from '../src/engine/wav';
import { openWithSim, readKv } from './helpers';

const rig = (page: Page): Promise<Rig> => readKv<Rig>(page, 'rig');
/** Waits until the screen is there: a key pressed before that goes nowhere. */
const openTone = async (page: Page, extra?: Record<string, unknown>): Promise<void> => {
  await openWithSim(page, '/tone', extra);
  await expect(page.getByRole('heading', { name: 'Tone', exact: true })).toBeVisible();
};
const sound = (page: Page) => page.locator('.outword');
const board = (page: Page) => page.getByRole('region', { name: 'From the Guitar to the Speaker' });
const names = (page: Page): Promise<string[]> => board(page).locator('.pick').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.split(',')[0]));

test('opens from Home, is off until you turn it on, and can be tried without a guitar', async ({ page }) => {
  await openWithSim(page);
  await page.getByRole('button', { name: 'Tone' }).click();
  await expect(page.getByRole('heading', { name: 'Tone', exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Amp Sound' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('amp-warning')).toHaveCount(0);
  await expect(sound(page)).toHaveText('Silent');

  await page.keyboard.press('Space');
  await expect(sound(page)).toHaveText(/^−\d+ dB$/, { timeout: 15_000 });
  await page.keyboard.press('Space');
  await expect(sound(page)).toHaveText('Silent', { timeout: 15_000 });

  await page.keyboard.press('o');
  await expect(page.getByTestId('amp-warning')).toContainText('howl');
  await expect(page.getByTestId('amp-warning')).toContainText('headphones');
  await expect.poll(async () => (await rig(page))?.on).toBe(true);
});

test('knobs turn with the keyboard, the wheel and by dragging, and stay turned', async ({ page }) => {
  await openTone(page);
  const treble = page.getByRole('slider', { name: 'Treble' });
  const before = Number(await treble.getAttribute('aria-valuenow'));
  await treble.focus();
  await page.keyboard.press('ArrowUp');
  await expect(treble).toHaveAttribute('aria-valuenow', String(before + 0.5));
  await page.keyboard.press('Home');
  await expect(treble).toHaveAttribute('aria-valuenow', '0');

  const box = (await treble.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 85, { steps: 5 });
  await page.mouse.up();
  await expect(treble).toHaveAttribute('aria-valuenow', '5');
  await treble.hover();
  await page.mouse.wheel(0, -100);
  await expect(treble).toHaveAttribute('aria-valuenow', '5.4');

  await expect(page.getByRole('button', { name: 'Choose a Sound' })).toContainText('Changed');
  await expect.poll(async () => (await rig(page))?.amp.values.treble).toBe(5.4);
  await page.reload();
  await page.locator('.brand').click();
  await page.evaluate(() => (location.hash = '/tone'));
  await expect(treble).toHaveAttribute('aria-valuenow', '5.4');
});

test('swap the amp and the speakers', async ({ page }) => {
  await openTone(page);
  await page.keyboard.press('a');
  await page.getByRole('dialog').getByRole('button', { name: 'Tangerine 120' }).click();
  await expect(page.getByRole('heading', { name: 'Tangerine 120' })).toBeVisible();
  await expect(page.getByText('Inspired by the Orange OR120.')).toBeVisible();
  await page.getByLabel('Speakers').selectOption({ index: 1 });
  await expect.poll(async () => { const r = await rig(page); return r?.amp.id === 'tangerine' && r.cab !== null; }).toBe(true);
  // Escape closes the sheet, not the screen.
  await page.keyboard.press('a');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tone', exact: true })).toBeVisible();
});

test('build a board: add, switch, move, drag and remove pedals', async ({ page }) => {
  await openTone(page, { rig: { on: false, preset: null, amp: { id: 'plexi', values: {} }, pedals: [], front: 0 } });
  await expect.poll(() => names(page)).toEqual(['Gold Panel 100']);
  for (const name of ['Mirror Delay', 'Jade Drive', 'Even Keel']) {
    await page.keyboard.press('p');
    await page.getByRole('dialog').getByRole('button', { name }).click();
  }
  // Each went to its usual place: compressor before drive, the delay after the amp.
  expect(await names(page)).toEqual(['Even Keel', 'Jade Drive', 'Gold Panel 100', 'Mirror Delay']);

  await board(page).getByRole('switch', { name: 'Jade Drive On' }).click();
  await expect(board(page).getByRole('switch', { name: 'Jade Drive On' })).toHaveText('Off');

  await board(page).getByRole('button', { name: /Jade Drive/ }).click();
  await page.getByRole('button', { name: '‹ Left' }).click();
  expect(await names(page)).toEqual(['Jade Drive', 'Even Keel', 'Gold Panel 100', 'Mirror Delay']);
  await board(page).getByRole('button', { name: /Jade Drive/ }).dragTo(board(page).getByRole('button', { name: /Mirror Delay/ }));
  expect(await names(page)).toEqual(['Even Keel', 'Gold Panel 100', 'Mirror Delay', 'Jade Drive']);
  await expect.poll(async () => { const r = await rig(page); return r && [r.front, ...r.pedals.map((p) => p.id)]; }).toEqual([1, 'comp', 'mirror', 'green']);

  await page.getByRole('button', { name: 'Remove' }).click();
  expect(await names(page)).toEqual(['Even Keel', 'Gold Panel 100', 'Mirror Delay']);
});

test('keep a sound of your own', async ({ page }) => {
  await openTone(page);
  await page.keyboard.press('n');
  await page.getByRole('slider', { name: 'Volume' }).first().press('End');
  await page.keyboard.press('s');
  await page.getByLabel('Name for the Sound You Have Now').fill('Attic');
  await page.getByRole('button', { name: 'Save as Mine' }).click();
  await expect(page.getByRole('button', { name: 'Choose a Sound' })).toContainText('Attic');
  await page.keyboard.press('s');
  await page.getByRole('dialog').getByRole('button', { name: /Arena Rock/ }).click();
  await expect(page.getByRole('heading', { name: 'Arena 800' })).toBeVisible();
  expect((await readKv<OwnPreset[]>(page, 'rigs')).map((p) => p.name)).toEqual(['Attic']);
  await page.keyboard.press('s');
  await page.getByRole('dialog').getByRole('button', { name: /^Attic/ }).click();
  await expect(page.getByRole('button', { name: 'Choose a Sound' })).toContainText('Attic');
  await page.keyboard.press('s');
  await page.getByTitle('Remove Attic').click();
  await expect.poll(async () => (await readKv<OwnPreset[]>(page, 'rigs')).length).toBe(0);
});

test('the old amp setting becomes a preset', async ({ page }) => {
  await openTone(page, { settings: { input: { kind: 'sim', deviceId: 'sim', label: 'Simulated Guitar', channel: 0 }, simAudible: false, amp: 'crunch' } });
  await expect(page.getByRole('switch', { name: 'Amp Sound' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Choose a Sound' })).toContainText('Classic Rock');
});

test('through a real input: you hear the rig, the delay is named, and detection still gets the dry guitar', async ({ baseURL }) => {
  const x = renderGuitar(makeGuitar(3000), Array.from({ length: 8 }, (_, i) => ({ time: 0.4 + i * 0.8, string: i % 6, fret: 3, duration: 0.7 })), { sampleRate: 48000, seconds: 7, seed: 4 });
  const wav = join(mkdtempSync(join(tmpdir(), 'fretcoach-tone-')), 'guitar.wav');
  writeFileSync(wav, encodeWav(x, 48000, 16));
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${baseURL}/#/setup`);
  await page.getByRole('button', { name: /Fake Default Audio Input|Use My Audio Interface/ }).first().click();
  await expect(page.getByText('Raw signal: echo cancellation, noise suppression and automatic gain are all off.')).toBeVisible();
  await page.evaluate(() => (location.hash = '/tone'));
  await expect(page.getByRole('heading', { name: 'Tone', exact: true })).toBeVisible();
  await expect(sound(page)).toHaveText('Silent');
  await page.keyboard.press('s');
  await page.getByRole('dialog').getByRole('button', { name: 'Modern Metal' }).click();
  await page.keyboard.press('o');
  await expect(sound(page)).toHaveText(/^−\d+ dB$/);
  await expect(page.getByTestId('amp-warning')).toContainText(/About \d+ ms Late/);
  await expect(page.getByTestId('amp-warning')).toContainText('direct monitoring on your interface off');
  console.log(await page.getByTestId('amp-warning').innerText());
  await page.evaluate(() => (location.hash = '/debug'));
  await expect(page.getByRole('cell', { name: 'G2', exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await browser.close();
});
