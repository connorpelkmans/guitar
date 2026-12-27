import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { makeGuitar, renderGuitar } from '../src/engine/sim/guitar';
import { encodeWav } from '../src/engine/wav';
import { autoPlay, openWithSim, readKv } from './helpers';

test('full calibration with the simulated guitar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Look around with a simulated guitar' }).click();
  await expect(page.locator('.source b')).toHaveText('Simulated guitar');
  await page.getByRole('button', { name: 'Calibrate my guitar' }).click();
  await autoPlay(page);
  await page.getByRole('button', { name: /Measure the silence/ }).click();
  await expect(page.getByText('Good level.')).toBeVisible();
  await page.getByRole('button', { name: /Next: tune/ }).click();
  await expect(page.getByRole('button', { name: /All in tune/ })).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('n');
  await expect(page.getByRole('heading', { name: 'Pick the low E string and let it ring.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Play along with the clicks.' })).toBeVisible({ timeout: 120_000 });
  await page.keyboard.press('n');
  await expect(page.getByText(/Your setup runs \d+ ms late/)).toBeVisible({ timeout: 40_000 });
  await page.keyboard.press('n');
  await expect(page.getByRole('heading', { name: 'That’s your guitar, learned.' })).toBeVisible();
  const p = await readKv<{ source: string; strings: { hz: number }[]; mute: { residualDb: number } }>(page, 'profile:sim');
  expect(p.source).toBe('calibrated');
  expect(p.strings[0].hz).toBeGreaterThan(81.8);
  expect(p.strings[0].hz).toBeLessThan(83);
  expect(p.mute.residualDb).toBeLessThan(-18);
  const timing = await readKv<{ offsetMs: number }>(page, 'timing:sim');
  // 18 ms of simulated interface latency plus Chrome's own output delay.
  expect(timing.offsetMs).toBeGreaterThan(10);
  expect(timing.offsetMs).toBeLessThan(120);
});

test('real input path: getUserMedia, raw settings, channel rows, notes and both delays', async () => {
  const guitar = makeGuitar(3000);
  const x = renderGuitar(guitar, Array.from({ length: 8 }, (_, i) => ({ time: 0.4 + i * 0.8, string: i % 6, fret: 3, duration: 0.7 })), { sampleRate: 48000, seconds: 7, seed: 4 });
  const wav = join(mkdtempSync(join(tmpdir(), 'fretcoach-e2e-')), 'guitar.wav');
  writeFileSync(wav, encodeWav(x, 48000, 16));
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:4173/#/setup');
  await page.getByRole('button', { name: /Fake Default Audio Input|Use my audio interface/ }).first().click();
  await expect(page.getByText('Raw signal: echo cancellation, noise suppression and automatic gain are all off.')).toBeVisible();
  await expect(page.getByText('Input 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Listen through your interface, not through here.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /through the browser anyway/ })).not.toBeChecked();
  await page.evaluate(() => (location.hash = '/debug'));
  await expect(page.getByRole('cell', { name: 'G2', exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('all off (checked with getSettings)')).toBeVisible();
  await expect(page.getByTestId('e2e-delay')).toContainText(/median \d+ ms/);
  await browser.close();
});

test('denied permission and unplugging are explained, and it recovers', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.goto('/#/setup');
  await page.getByRole('button', { name: 'Use my audio interface' }).click();
  await expect(page.getByText('Chrome isn’t allowed to use your audio input.')).toBeVisible();
  // An unplugged interface ends its track; replay that with a stand-in stream.
  await page.evaluate(() => {
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(dest.stream);
    (window as unknown as { unplug: () => void }).unplug = () => dest.stream.getAudioTracks()[0].onended!(new Event('ended'));
  });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Which input is the guitar on?' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { unplug: () => void }).unplug());
  await expect(page.getByText('was unplugged.')).toBeVisible();
});

test('warns when Chrome keeps processing switched on', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const stream = ctx.createMediaStreamDestination().stream;
      const track = stream.getAudioTracks()[0];
      track.getSettings = () => ({ echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 2, sampleRate: 48000, deviceId: 'x' });
      return stream;
    };
  });
  await page.goto('/#/setup');
  await page.getByRole('button', { name: 'Use my audio interface' }).click();
  await expect(page.getByText('Chrome kept noise suppression and automatic gain switched on.')).toBeVisible();
  await expect(page.getByText('Input 2', { exact: true })).toBeVisible();
});

test('debug view shows the chord check', async ({ page }) => {
  await openWithSim(page, '/debug');
  await page.keyboard.press('g');
  await expect(page.getByText(/heard; computed in/)).toBeVisible();
});
