import { expect, test } from '@playwright/test';
import { autoPlay, guitarPro, openWithSim, profile, readKv } from './helpers';

test('a Guitar Pro file: choose the track, read what is different, play it, remove it', async ({ page }) => {
  await openWithSim(page, '/path/riffs');
  await page.getByRole('button', { name: /Add a Song/ }).click();
  await page.getByTestId('file').setInputFiles({ name: 'garage.gp', mimeType: 'application/octet-stream', buffer: guitarPro() });
  await expect(page.getByText('Standard · 11 Notes')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Drop D · 4 Notes')).toBeVisible();
  await expect(page.getByText('This is a drum track.')).toBeVisible();
  await expect(page.getByTestId('remarks')).toContainText('Harmonics are left out');
  await expect(page.getByTestId('remarks')).toContainText('(bar 3)');
  await page.getByRole('button', { name: /Save and Play/ }).click();
  await expect(page.getByRole('heading', { name: 'Garage Door' })).toBeVisible();
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(85);

  // It is still there after a reload, and only there until it is removed.
  await page.reload();
  await page.evaluate(() => (location.hash = '/path/riffs'));
  await expect(page.getByRole('button', { name: /Garage Door/ }).first()).toBeVisible();
  await page.getByTitle('Remove Garage Door').click();
  await page.getByRole('button', { name: 'Remove It' }).click();
  await expect(page.getByRole('button', { name: /Garage Door/ })).toHaveCount(0);
});

test('a file that is not music is explained', async ({ page }) => {
  await openWithSim(page, '/add/fingerstyle');
  await page.getByTestId('file').setInputFiles({ name: 'notes.xml', mimeType: 'text/xml', buffer: Buffer.from('<?xml version="1.0"?><html></html>') });
  await expect(page.getByRole('alert')).toContainText('can’t find a tab in this text', { timeout: 20_000 });
  await page.getByTestId('file').setInputFiles({ name: 'broken.gp5', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('\x18FICHIER GUITAR PRO v5.10'), Buffer.alloc(200, 7)]) });
  await expect(page.getByRole('alert')).toContainText('can’t read that file', { timeout: 20_000 });
});

test('the amp sound changes what you hear, not what is detected', async ({ page }) => {
  await openWithSim(page, '/setup');
  await expect(page.getByTestId('amp-warning')).toHaveCount(0);
  await page.getByRole('group', { name: 'Amp Sound' }).getByRole('button', { name: 'On' }).click();
  await expect(page.getByTestId('amp-warning')).toContainText('howl');
  // The dirtiest sound there is: detection must not notice.
  await page.getByRole('button', { name: 'Amps and Pedals' }).click();
  await expect(page.getByRole('heading', { name: 'Tone', exact: true })).toBeVisible();
  await page.keyboard.press('s');
  await page.getByRole('dialog').getByRole('button', { name: 'Modern Metal' }).click();
  await page.evaluate(() => (location.hash = '/play/f3-first-frets'));
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(90);
  expect(await readKv<{ on: boolean; preset: string }>(page, 'rig')).toMatchObject({ on: true, preset: 'metal' });
});

test('palm-mute calibration learns open and muted notes', async ({ page }) => {
  // Start from a profile that has never heard a palm mute.
  await openWithSim(page, '/calibrate/palm', { 'profile:sim': { ...profile, palmMute: undefined } });
  await autoPlay(page);
  await expect(page.getByRole('heading', { name: 'I Know Your Palm Mute Now' })).toBeVisible({ timeout: 60_000 });
  const p = await readKv<{ palmMute: { openDecay: number; mutedDecay: number } }>(page, 'profile:sim');
  expect(p.palmMute.mutedDecay).toBeGreaterThan(p.palmMute.openDecay * 1.6);
});
