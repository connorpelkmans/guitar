/**
 * Prints the built-in pieces as tab sheets with three music programs, as typed text and the way websites show them, to measure how well the tab reader works.
 *   npx tsx tools/tabsheets/make.ts <folder> [piece ids...]
 * KINDS=site prints only those of the websites. Needs LilyPond and MuseScore 3 on this computer; neither is part of FretCoach.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { pieces } from '../../content/pieces';
import { STYLES, writable, writeTab } from '../../tests/tabtext';
import { alphaTex } from './alphatex';
import { lilypond, type LilyStyle } from './lilypond';
import { musicXml } from './musicxml';
import { SITE, website } from './website';

const folder = resolve(process.argv[2]);
const only = process.argv.slice(3);
mkdirSync(folder, { recursive: true });
const list = pieces.filter((p) => !only.length || only.includes(p.id));
/** `shown`: what the sheet really shows. MuseScore chooses other strings for some notes, and prints muted ones as "0". */
const made: { file: string; piece: string; kind: string; shown?: Shown[][] }[] = [];
const note = (file: string, piece: string, kind: string, shown?: Shown[][]): void => void made.push({ file, piece, kind, shown });

interface Shown { at: number; string: number; fret: number; dead?: boolean }
/** MuseScore moves some notes to other strings. Its own export says where they went. */
function shownIn(xml: string): Shown[][] {
  let divisions = 1;
  return [...xml.matchAll(/<measure [^>]*>([\s\S]*?)<\/measure>/g)].map(([, bar]) => {
    const out: Shown[] = [];
    let at = 0;
    let start = 0;
    for (const [all, tag, body] of bar.matchAll(/<(note|backup|forward|attributes)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const num = (name: string): number => Number(new RegExp(`<${name}>(\\d+)</${name}>`).exec(body)?.[1] ?? NaN);
      if (tag === 'attributes') divisions = num('divisions') || divisions;
      else if (tag === 'backup') at -= num('duration') / divisions;
      else if (tag === 'forward') at += num('duration') / divisions;
      else {
        if (!body.includes('<chord/>')) {
          start = at;
          at += (num('duration') || 0) / divisions;
        }
        if (Number.isFinite(num('string')) && !/<tie type="stop"/.test(all)) out.push({ at: start, string: num('string'), fret: num('fret') });
      }
    }
    return out;
  });
}


const LILY: Record<string, LilyStyle & { dpi: number }> = {
  'lily-tab': { layout: 'tab', staffSize: 20, dpi: 150, chords: true },
  'lily-both': { layout: 'both', staffSize: 18, dpi: 200 },
  'lily-plain': { layout: 'plain', staffSize: 22, dpi: 110, chords: true, font: "\\override TabNoteHead.font-series = #'medium" },
};
const TYPED: Record<string, { style: keyof typeof STYLES; css: string }> = {
  'typed-light': { style: 'classic', css: 'font:14px \'DejaVu Sans Mono\';background:#fff;color:#111' },
  'typed-dark': { style: 'bare', css: 'font:15px \'JetBrains Mono\';background:#16181c;color:#e6e6e6;font-variant-ligatures:none' },
  'typed-courier': { style: 'wide', css: 'font:13px \'Liberation Mono\';background:#fdf6e3;color:#333;line-height:1.15' },
  'typed-small': { style: 'tight', css: 'font:12px \'FreeMono\';font-weight:600;background:#fff;color:#000' },
};
/** `strings`: written for a bass or a seven-string guitar instead, by moving the piece `down` this many strings. */
const GP: Record<string, { stave: string; scale: number; font: string; rhythm?: string; strings?: string; down?: number }> = {
  'gp-tab': { stave: 'Tab', scale: 1, font: 'Arial, "Liberation Sans"' },
  'gp-stems': { stave: 'Tab', scale: 1, font: '"DejaVu Sans"', rhythm: 'ShowWithBars' },
  'gp-both': { stave: 'ScoreTab', scale: 0.9, font: 'Arial, "Liberation Sans"' },
  'gp-serif': { stave: 'Tab', scale: 1.2, font: '"Liberation Serif"' },
  'gp-bass': { stave: 'Tab', scale: 1, font: 'Arial, "Liberation Sans"', rhythm: 'ShowWithBars', strings: 'G2 D2 A1 E1', down: -2 },
  'gp-seven': { stave: 'ScoreTab', scale: 0.9, font: 'Arial, "Liberation Sans"', strings: 'E4 B3 G3 D3 A2 E2 B1', down: 1 },
};

const browser = await chromium.launch();
async function typed(page: Page): Promise<void> {
  for (const [kind, { style, css }] of Object.entries(TYPED)) for (const p of list.filter((x) => writable(x, STYLES[style]))) {
    const text = writeTab(p, STYLES[style]).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    await page.setContent(`<body style="margin:0;background:inherit"><pre style="margin:0;padding:18px 22px;display:inline-block;${css}">${text}</pre>`);
    const file = `${p.id}.${kind}.png`;
    await page.locator('pre').screenshot({ path: join(folder, file) });
    note(file, p.id, kind);
  }
}
async function guitarPro(page: Page): Promise<void> {
  const dist = resolve('node_modules/@coderline/alphatab/dist');
  await page.route('http://sheets.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<body style="margin:0;background:#fff"><div id="a" style="width:1100px"></div><script src="/alphaTab.js"></script>' });
    await route.fulfill({ path: join(dist, path) });
  });
  for (const [kind, { stave, scale, font, rhythm, strings, down = 0 }] of Object.entries(GP)) for (const own of list) {
    const p = down ? { ...own, bars: own.bars.map((b) => ({ ...b, notes: b.notes.map((n) => ({ ...n, string: n.string + down })) })) } : own;
    if (p.bars.some((b) => b.notes.some((n) => n.string < 1))) continue;
    const tex = alphaTex(p, strings);
    if (!tex) continue;
    await page.goto('http://sheets.test/');
    await page.evaluate(async ([source, profile, size, family, mode]) => {
      const lib = (globalThis as unknown as { alphaTab: typeof import('@coderline/alphatab') }).alphaTab;
      const api = new lib.AlphaTabApi(document.getElementById('a')!, {
        core: { fontDirectory: '/font/', useWorkers: false, enableLazyLoading: false, engine: 'svg' },
        display: { staveProfile: profile, scale: size, resources: { tablatureFont: `13px ${family}` } }, notation: { elements: { guitarTuning: false }, rhythmMode: mode },
      } as never);
      await new Promise<void>((done, fail) => {
        api.postRenderFinished.on(() => done());
        api.error.on((e) => fail(e));
        api.tex(source as string);
      });
      await document.fonts.ready;
    }, [tex, stave, scale, font, rhythm ?? 'Automatic'] as const);
    await page.waitForTimeout(150);
    const file = `${p.id}.${kind}.png`;
    await page.locator('#a').screenshot({ path: join(folder, file) });
    note(file, p.id, kind, down ? p.bars.map((b) => b.notes) : undefined);
  }
}
async function sites(page: Page): Promise<void> {
  const font = readFileSync('node_modules/@coderline/alphatab/dist/font/Bravura.woff2').toString('base64');
  for (const [kind, look] of Object.entries(SITE)) for (const p of list) {
    const svg = website(p, look);
    if (!svg) continue;
    await page.setContent(`<style>@font-face{font-family:Bravura;src:url(data:font/woff2;base64,${font})}body{margin:0}</style>${svg}`);
    await page.evaluate(() => document.fonts.load('20px Bravura').then(() => document.fonts.ready));
    const file = `${p.id}.${kind}.png`;
    await page.locator('svg').screenshot({ path: join(folder, file) });
    note(file, p.id, kind);
  }
}
const kinds = process.env.KINDS ?? '';
if (!kinds || kinds.includes('site')) await sites(await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1.5 }));
if (kinds) {
  await browser.close();
  writeFileSync(join(folder, 'sheets.json'), JSON.stringify(made, null, 1));
  process.exit(0);
}
await typed(await browser.newPage({ viewport: { width: 1500, height: 900 } }));
await guitarPro(await browser.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 1.4 }));
await browser.close();

for (const p of list) {
  for (const [kind, style] of Object.entries(LILY)) {
    const text = lilypond(p, style);
    if (!text) continue;
    const base = `${p.id}.${kind}`;
    writeFileSync(join(folder, `${base}.ly`), text);
    execFileSync('lilypond', ['-s', '--png', `-dresolution=${style.dpi}`, '-o', base, `${base}.ly`], { cwd: folder, stdio: 'ignore' });
    rmSync(join(folder, `${base}.ly`));
    if (existsSync(join(folder, `${base}.png`))) note(`${base}.png`, p.id, kind);
  }
  for (const [kind, both, dpi] of [['muse-tab', false, 130], ['muse-both', true, 160]] as const) {
    const xml = musicXml(p, both);
    if (!xml) continue;
    const base = `${p.id}.${kind}`;
    writeFileSync(join(folder, `${base}.musicxml`), xml);
    execFileSync('mscore3', ['-r', String(dpi), '-o', `${base}.png`, `${base}.musicxml`], { cwd: folder, stdio: 'ignore', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' } });
    const again = join(folder, `${base}.again.musicxml`);
    execFileSync('mscore3', ['-o', again, `${base}.musicxml`], { cwd: folder, stdio: 'ignore', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' } });
    const shown = shownIn(readFileSync(again, 'utf8'));
    rmSync(again);
    rmSync(join(folder, `${base}.musicxml`));
    if (existsSync(join(folder, `${base}-1.png`)) && !existsSync(join(folder, `${base}-2.png`))) {
      renameSync(join(folder, `${base}-1.png`), join(folder, `${base}.png`));
      note(`${base}.png`, p.id, kind, shown);
    }
  }
}
writeFileSync(join(folder, 'sheets.json'), JSON.stringify(made, null, 1));
console.log(`${made.length} sheets of ${list.length} pieces in ${folder}`);
