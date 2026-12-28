/** Take screenshots of the main screens with the simulated guitar: npx tsx e2e/shots/shots.ts <folder> [name...] */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import type { Chart } from '../../src/engine/chart';
import { encodeWav } from '../../src/engine/wav';
import { makeRecording } from '../../tools/band/recording';
import { guitarPro, autoPlay, openWithSim, setMute } from '../helpers';

const [dir = 'shots', ...only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const base = 'http://localhost:4173';

type Shot = { name: string; path?: string; sim?: boolean; prepare?: (page: Page) => Promise<void> };
const say = (page: Page, text: string | RegExp) => page.getByTestId('say').filter({ hasText: text }).waitFor({ timeout: 60_000 });

const sheet = async (page: Page, name: string): Promise<void> => {
  await page.getByTestId('file').setInputFiles({ name: `${name}.png`, mimeType: 'image/png', buffer: readFileSync(new URL(`../../tests/fixtures/sheets/${name}.png`, import.meta.url)) });
  await page.getByTestId('read-count').waitFor({ timeout: 60_000 });
};

const SHOTS: Shot[] = [
  { name: 'welcome', sim: false },
  { name: 'home' },
  { name: 'setup', path: '/setup' },
  { name: 'tuner', path: '/tuner', prepare: async (p) => { await p.keyboard.press('g'); await p.waitForTimeout(900); } },
  { name: 'calibrate', path: '/calibrate' },
  { name: 'calibrate-strings', path: '/calibrate/strings', prepare: async (p) => { await autoPlay(p); await p.waitForTimeout(9000); } },
  { name: 'debug', path: '/debug', prepare: async (p) => { await p.keyboard.press('g'); await p.waitForTimeout(2500); } },
  { name: 'doctor-pick', path: '/doctor/C', prepare: async (p) => { await setMute(p, 'G'); await p.keyboard.press('g'); await say(p, /isn't ringing/i); } },
  { name: 'doctor-fix', path: '/doctor/C', prepare: async (p) => { await setMute(p, 'G'); await autoPlay(p); await say(p, /^Your G string isn't ringing$/i); } },
  { name: 'doctor-passed', path: '/doctor/Em', prepare: async (p) => { await autoPlay(p); await say(p, /clean\. Three/i); } },
  { name: 'path', path: '/path/fingerstyle' },
  { name: 'pop', path: '/pop' },
  { name: 'play-pop', path: '/play/q1-paper-phones', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('Space'); await p.waitForTimeout(9000); } },
  { name: 'recording', path: '/recording/g1-neon-sign', prepare: async (p) => {
    const r = makeRecording(JSON.parse(readFileSync(new URL('../../src/charts/g1-neon-sign.json', import.meta.url), 'utf8')) as Chart, { seed: 41, intro: 2, key: -1 });
    await p.getByTestId('recording').setInputFiles({ name: 'My Copy.wav', mimeType: 'audio/wav', buffer: Buffer.from(encodeWav(r.samples, r.sampleRate, 16)) });
    await p.getByTestId('fit').waitFor({ timeout: 30_000 });
  } },
  { name: 'lesson-chords', path: '/lesson/f6-c-g-d', prepare: async (p) => { await setMute(p, 'B'); await p.keyboard.press('g'); await p.waitForTimeout(2500); } },
  { name: 'play-ready', path: '/play/s5-amazing-grace' },
  { name: 'play-fingerstyle', path: '/play/s5-amazing-grace', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('Space'); await p.waitForTimeout(11000); } },
  { name: 'play-riff', path: '/play/r8-full-speed', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('Space'); await p.waitForTimeout(9000); } },
  { name: 'play-highway', path: '/play/s3-night-bus', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('v'); await p.keyboard.press('Space'); await p.waitForTimeout(9000); } },
  { name: 'play-strum', path: '/play/f8-strumming', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('Space'); await p.waitForTimeout(14500); } },
  { name: 'play-wait', path: '/play/f4-little-steps', prepare: async (p) => { await p.getByRole('button', { name: 'Wait for me' }).waitFor(); await p.keyboard.press('w'); await p.waitForTimeout(1200); await p.keyboard.press('g'); await p.waitForTimeout(1800); } },
  { name: 'import', path: '/add/riffs', prepare: async (p) => { await p.getByTestId('file').setInputFiles({ name: 'garage.gp', mimeType: 'application/octet-stream', buffer: guitarPro() }); await p.getByTestId('remarks').waitFor(); } },
  { name: 'add-song', path: '/add/riffs' },
  { name: 'add-review', path: '/add/riffs', prepare: async (p) => { await sheet(p, 'g3-iron-stairs.gp-stems'); } },
  { name: 'add-fix', path: '/add/riffs', prepare: async (p) => { await sheet(p, 'r7-bends.muse-both'); await p.locator('#bar-1 .readbar .note').first().click(); await p.waitForTimeout(500); } },
  { name: 'add-bass', path: '/add/riffs', prepare: async (p) => { await sheet(p, 'g3-iron-stairs.gp-bass'); } },
  { name: 'setup-amp', path: '/setup', prepare: async (p) => { await p.getByRole('group', { name: 'Amp Sound' }).getByRole('button', { name: 'On' }).click(); } },
  { name: 'tone', path: '/tone' },
  { name: 'tone-pedal', path: '/tone', prepare: async (p) => { await p.keyboard.press('o'); await p.keyboard.press('p'); await p.getByRole('dialog').getByRole('button', { name: 'Jade Drive' }).click(); } },
  { name: 'tone-amps', path: '/tone', prepare: async (p) => { await p.keyboard.press('a'); } },
  { name: 'tone-pedals', path: '/tone', prepare: async (p) => { await p.keyboard.press('p'); } },
  { name: 'calibrate-palm', path: '/calibrate/palm', prepare: async (p) => { await autoPlay(p); await p.waitForTimeout(3500); } },
  { name: 'echo', path: '/echo', prepare: async (p) => { await p.keyboard.press('Space'); await autoPlay(p); await p.waitForTimeout(9000); } },
  { name: 'lab', path: '/lab', prepare: async (p) => { await autoPlay(p); await p.getByRole('button', { name: /C chord, G string muted/i }).click(); await p.keyboard.press('Space'); await say(p, /Did you play/i); } },
  { name: 'lab-timed', path: '/lab', prepare: async (p) => { await autoPlay(p); await p.getByRole('button', { name: 'Everything' }).click(); await p.getByRole('button', { name: /Palm mutes on the low strings/i }).first().click(); await p.keyboard.press('Space'); await p.waitForTimeout(5200); } },
  { name: 'lab-kept', path: '/lab', prepare: async (p) => { await autoPlay(p); await p.getByRole('button', { name: /A string: open/i }).click(); await p.keyboard.press('Space'); await say(p, /Did you play/i); await p.keyboard.press('k'); await say(p, /I heard/i); } },
  { name: 'play-done', path: '/play/r7-bends', prepare: async (p) => { await autoPlay(p); await p.keyboard.press('Space'); await p.getByTestId('score').waitFor({ timeout: 60_000 }); await p.waitForTimeout(1800); } },
];

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
const wanted = SHOTS.filter((s) => only.length === 0 || only.includes(s.name));
const queue = [...wanted];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    const page = await browser.newPage({ baseURL: base, viewport: { width: Number(process.env.W ?? 1440), height: Number(process.env.H ?? 900) } });
    try {
      if (s.sim === false) {
        await page.goto('/');
        await page.waitForTimeout(500);
      } else await openWithSim(page, s.path);
      await s.prepare?.(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${s.name}.png` });
      console.log('ok', s.name);
    } catch (e) {
      console.log('FAILED', s.name, String(e).split('\n')[0]);
      await page.screenshot({ path: `${dir}/${s.name}.png` });
    }
    await page.close();
  }
}));
await browser.close();
