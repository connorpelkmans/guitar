/** Take screenshots of the main screens with the simulated guitar: npx tsx e2e/shots/shots.ts <folder> [name...] */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { autoPlay, openWithSim, setMute } from '../helpers';

const [dir = 'shots', ...only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const base = 'http://localhost:4173';

type Shot = { name: string; path?: string; sim?: boolean; prepare?: (page: Page) => Promise<void> };
const say = (page: Page, text: string | RegExp) => page.getByTestId('say').filter({ hasText: text }).waitFor({ timeout: 60_000 });

const SHOTS: Shot[] = [
  { name: 'welcome', sim: false },
  { name: 'home' },
  { name: 'setup', path: '/setup' },
  { name: 'tuner', path: '/tuner', prepare: async (p) => { await p.keyboard.press('g'); await p.waitForTimeout(900); } },
  { name: 'calibrate', path: '/calibrate' },
  { name: 'calibrate-strings', path: '/calibrate/strings', prepare: async (p) => { await autoPlay(p); await p.waitForTimeout(9000); } },
  { name: 'debug', path: '/debug', prepare: async (p) => { await p.keyboard.press('g'); await p.waitForTimeout(2500); } },
  { name: 'doctor-pick', path: '/doctor/C', prepare: async (p) => { await setMute(p, 'G'); await p.keyboard.press('g'); await say(p, /isn't ringing/); } },
  { name: 'doctor-fix', path: '/doctor/C', prepare: async (p) => { await setMute(p, 'G'); await autoPlay(p); await say(p, /^Your G string isn't ringing\.$/); } },
  { name: 'doctor-passed', path: '/doctor/Em', prepare: async (p) => { await autoPlay(p); await say(p, /clean\. Three/); } },
];

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
const wanted = SHOTS.filter((s) => only.length === 0 || only.includes(s.name));
const queue = [...wanted];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    const page = await browser.newPage({ baseURL: base, viewport: { width: 1440, height: 900 } });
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
