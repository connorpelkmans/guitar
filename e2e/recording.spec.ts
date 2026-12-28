import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Chart } from '../src/engine/chart';
import { encodeWav } from '../src/engine/wav';
import { makeRecording, type Take } from '../tools/band/recording';
import { autoPlay, openWithSim, readKv } from './helpers';

/** SYNTHETIC: made from the chart, not anyone's recording. */
function file(id: string, take: Take): { name: string; mimeType: string; buffer: Buffer } {
  const chart = JSON.parse(readFileSync(new URL(`../src/charts/${id}.json`, import.meta.url), 'utf8')) as Chart;
  const r = makeRecording(chart, take);
  return { name: 'My Copy.wav', mimeType: 'audio/wav', buffer: Buffer.from(encodeWav(r.samples.map((x) => x * 0.6), r.sampleRate, 16)) };
}
const add = async (page: Page, id: string, take: Take): Promise<void> => {
  await openWithSim(page, `/recording/${id}`);
  await page.getByTestId('recording').setInputFiles(file(id, take));
};
const ID = 'g1-neon-sign';

test('a recording takes the place of the band, and playing with it is scored', async ({ page }) => {
  await add(page, ID, { seed: 41, speed: 1.05, drift: 0.015, intro: 2, key: -1 });
  await expect(page.getByTestId('fit')).toHaveText('✓ It Fits', { timeout: 30_000 });
  await expect(page.getByText('The recording sounds 1 semitone lower than the tab, so I move it to match.')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Recording On' })).toBeVisible();
  await autoPlay(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('score')).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1700);
  expect(Number(await page.getByTestId('score').innerText())).toBeGreaterThan(90);
  const saved = await readKv<{ items: Record<string, { best: number }> }>(page, 'progress:sim');
  expect(saved.items[ID].best).toBeGreaterThan(90);
});

test('the recording is still there after a restart, and can be switched off, moved and removed', async ({ page }) => {
  await add(page, ID, { seed: 42, intro: 1 });
  await expect(page.getByTestId('fit')).toHaveText('✓ It Fits', { timeout: 30_000 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Recording On' })).toBeVisible();
  await page.reload();
  await page.locator('.brand').click();
  await page.evaluate((id) => (location.hash = `/play/${id}`), ID);
  await page.getByRole('button', { name: 'Use the Band' }).click();
  await expect(page.getByRole('button', { name: 'Band On' })).toBeVisible();
  await page.getByRole('button', { name: 'Use My Recording' }).click();
  await expect(page.getByRole('button', { name: 'Recording On' })).toBeVisible();
  await page.getByRole('button', { name: 'Change Recording' }).click();
  await expect(page.getByTestId('fit')).toHaveText('Ready to Play');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('fit')).toHaveText('Moved. Listen Again.');
  await page.getByRole('button', { name: 'Remove It' }).click();
  await expect(page.getByRole('button', { name: 'Add My Recording' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Band On' })).toBeVisible();
});

test('a file that is not music gets a clear answer', async ({ page }) => {
  await openWithSim(page, `/recording/${ID}`);
  await page.getByTestId('recording').setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not music at all') });
  await expect(page.getByText('I can’t play that file. MP3, WAV, M4A, OGG and FLAC work.')).toBeVisible();
});

test('progress and songs from before recordings existed are still there', async ({ page }) => {
  await page.goto('/people/LICENSE.txt');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('fretcoach', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('takes', { keyPath: 'id' });
        r.result.createObjectStore('imports', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put('kept', 'old');
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await openWithSim(page);
  expect(await readKv(page, 'old')).toBe('kept');
});
