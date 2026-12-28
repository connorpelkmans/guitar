import * as alphaTab from '@coderline/alphatab/core';
import { expect, type Page } from '@playwright/test';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';

/** Profile of the app's own simulated guitar, built with the same code the calibration screen uses. */
const simGuitar = makeGuitar(2024);
simGuitar.gainDb = -3;
export const profile = calibrateSim('modal', simGuitar, 48000);

type Kv = Record<string, unknown>;

/** Open the app with the simulated guitar connected and calibrated. */
export async function openWithSim(page: Page, path = '/', extra: Kv = {}): Promise<void> {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Play. I’ll Listen.' })).toBeVisible();
  const kv: Kv = {
    settings: { input: { kind: 'sim', deviceId: 'sim', label: 'Simulated Guitar', channel: 0 }, simAudible: false },
    'profile:sim': profile,
    'timing:sim': { offsetMs: 28, spreadMs: 5, taps: 12, at: new Date().toISOString(), outputMs: 0 },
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
  await expect(page.locator('.source b')).toHaveText('Simulated Guitar');
  if (path !== '/') await page.evaluate((p) => (location.hash = p), path);
}

export const dock = (page: Page) => page.getByLabel('Simulated Guitar', { exact: true });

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

/** A Guitar Pro 7 file written on the spot, so no one's song is in the repository. */
export function guitarPro(): Buffer {
  const tex = `\\title "Garage Door" \\tempo 100
.
\\track "Rhythm" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\section "Riff" 0.6{pm}.4 3.6.4 0.6{pm}.4 5.6.4 | 7.5{h}.4 9.5.4 7.5.2 | 12.6{nh}.1 | (0.6 2.5 2.4).1
\\track "Low" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 D2) 0.6.1 | 0.6.1 | 0.6.1 | 0.6.1
\\track "Kit" \\instrument percussion \\articulation defaults KickHit.1 | KickHit.1 | KickHit.1 | KickHit.1`;
  return Buffer.from(new alphaTab.exporter.Gp7Exporter().export(alphaTab.importer.ScoreLoader.loadAlphaTex(tex), null as never));
}
