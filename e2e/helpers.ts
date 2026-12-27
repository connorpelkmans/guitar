import { expect, type Page } from '@playwright/test';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';

/** Profile of the app's own simulated guitar, built with the same code the calibration screen uses. */
const simGuitar = makeGuitar(2024);
simGuitar.gainDb = -3;
const profile = calibrateSim('modal', simGuitar, 48000);

type Kv = Record<string, unknown>;

/** Open the app with the simulated guitar connected and calibrated. */
export async function openWithSim(page: Page, path = '/', extra: Kv = {}): Promise<void> {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Play. I’ll listen.' })).toBeVisible();
  const kv: Kv = {
    settings: { input: { kind: 'sim', deviceId: 'sim', label: 'Simulated guitar', channel: 0 }, simAudible: false },
    'profile:sim': profile,
    'timing:sim': { offsetMs: 28, spreadMs: 5, taps: 12, at: new Date().toISOString() },
    ...extra,
  };
  await page.evaluate(async (entries) => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('fretcoach');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const tx = db.transaction('kv', 'readwrite');
    for (const [k, v] of Object.entries(entries)) tx.objectStore('kv').put(v, k);
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, kv);
  await page.reload();
  await page.locator('.brand').click();
  await expect(page.locator('.source b')).toHaveText('Simulated guitar');
  if (path !== '/') await page.evaluate((p) => (location.hash = p), path);
}

export const dock = (page: Page) => page.getByLabel('Simulated guitar', { exact: true });

export async function setMute(page: Page, name: string): Promise<void> {
  await dock(page).getByLabel('Muted string').selectOption({ label: name });
}

export async function autoPlay(page: Page, on = true): Promise<void> {
  await dock(page).getByLabel('Auto-play').setChecked(on);
}

export const readKv = <T>(page: Page, key: string): Promise<T> =>
  page.evaluate(async (k) => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('fretcoach');
      r.onsuccess = () => ok(r.result);
    });
    const v = await new Promise<unknown>((ok) => {
      const r = db.transaction('kv').objectStore('kv').get(k);
      r.onsuccess = () => ok(r.result);
    });
    db.close();
    return v;
  }, key) as Promise<T>;
