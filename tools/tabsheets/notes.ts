/**
 * Prints pieces as ordinary notes and measures how well they are read back.
 *   npx tsx tools/tabsheets/notes.ts make <folder> [--held] [piece ids...]      --held: some notes are held over bar lines
 *   npx tsx tools/tabsheets/notes.ts score <folder> [part of the file name] [--photo] [--gap pixels] [--share k/n] [--json file]
 * SYNTHETIC: our own pieces, printed by MuseScore, LilyPond and alphaTab.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { pieces } from '../../content/pieces';
import { Rng } from '../../src/engine/rng';
import { inkOf } from '../../src/tabs/image/bitmap';
import { readPicture } from '../../src/tabs/image/index';
import { partsOf } from '../../src/tabs/image/score';
import { findStaves } from '../../src/tabs/image/staves';
import { bandOf, bandXml, type Band } from './band';
import { compareParts, type NoteSheet, type NoteTally } from './compare';
import { photo, shrink } from './photo';
import { readPng } from './png';
import { loadNets } from './score';


const [task, where, ...rest] = process.argv.slice(2);
if (task === 'make') await make(resolve(where), rest);
else if (task === 'score') score(resolve(where), rest);

async function make(folder: string, args: string[]): Promise<void> {
  const held = args.includes('--held');
  const only = args.filter((a) => !a.startsWith('--'));
  mkdirSync(folder, { recursive: true });
  const made: NoteSheet[] = [];
  const list = pieces.filter((p) => !only.length || only.includes(p.id));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 1.4 });
  const dist = resolve('node_modules/@coderline/alphatab/dist');
  await page.route('http://sheets.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<body style="margin:0;background:#fff"><div id="a" style="width:1100px"></div><script src="/alphaTab.js"></script>' });
    await route.fulfill({ path: join(dist, path) });
  });
  const quiet = { cwd: folder, stdio: 'ignore' as const, env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' } };
  for (const [i, p] of list.entries()) for (const whole of [false, true]) {
    const band = bandOf(p, whole, i, i % 3 === 2, held);
    if (!band) continue;
    const base = `${p.id}.${whole ? 'band' : 'solo'}`;
    const note = (kind: string, from: string): void => {
      // More than one page: the first is enough, but then only its bars count. Leave those out.
      if (!existsSync(join(folder, from))) return;
      const file = `${base}-${kind}.png`;
      renameSync(join(folder, from), join(folder, file));
      // MuseScore leaves out the 15 under a clef and prints what sounds. On paper that is a plain guitar clef, an octave lower.
      const parts = truthOf(band).map((t) => (kind === 'muse' && t.clef === 'G15' ? { ...t, clef: 'G' as const, truth: t.truth.map((bar) => bar.map((n) => ({ ...n, midi: n.midi - 12 }))) } : t));
      made.push({ file, piece: p.id, kind: `${whole ? 'band' : 'solo'}-${kind}`, parts });
    };
    const xml = bandXml(band);
    writeFileSync(join(folder, `${base}.musicxml`), xml);
    execFileSync('mscore3', ['-r', whole ? '150' : '120', '-o', `${base}.png`, `${base}.musicxml`], quiet);
    if (!existsSync(join(folder, `${base}-2.png`))) note('muse', `${base}-1.png`);
    for (let k = 1; existsSync(join(folder, `${base}-${k}.png`)); k++) rmSync(join(folder, `${base}-${k}.png`));
    try {
      execFileSync('musicxml2ly', ['-o', `${base}.ly`, `${base}.musicxml`], quiet);
      const ly = readFileSync(join(folder, `${base}.ly`), 'utf8').replace(/\\header\s*\{/, `#(set-global-staff-size ${whole ? 15 : 18})\n\\header { tagline = ##f`);
      writeFileSync(join(folder, `${base}.ly`), ly);
      execFileSync('lilypond', ['-s', '--png', '-dresolution=150', '-o', base, `${base}.ly`], quiet);
      if (!existsSync(join(folder, `${base}-page2.png`))) note('lily', existsSync(join(folder, `${base}.png`)) ? `${base}.png` : `${base}-page1.png`);
      for (let k = 1; existsSync(join(folder, `${base}-page${k}.png`)); k++) rmSync(join(folder, `${base}-page${k}.png`));
    } catch (e) {
      console.log(base, 'LilyPond:', (e as Error).message.split('\n')[0]);
    }
    rmSync(join(folder, `${base}.ly`), { force: true });
    await page.goto('http://sheets.test/');
    await page.evaluate(async ([source, size]) => {
      const lib = (globalThis as unknown as { alphaTab: typeof import('@coderline/alphatab') }).alphaTab;
      const api = new lib.AlphaTabApi(document.getElementById('a')!, {
        core: { fontDirectory: '/font/', useWorkers: false, enableLazyLoading: false, engine: 'svg', tracks: [0, 1, 2, 3, 4] }, display: { staveProfile: 'Score', scale: size },
      } as never);
      await new Promise<void>((done, fail) => {
        api.postRenderFinished.on(() => done());
        api.error.on((e) => fail(e));
        const score = lib.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(source as string), api.settings);
        api.renderScore(score, score.tracks.map((_, k) => k));
      });
      await document.fonts.ready;
    }, [xml, whole ? 0.8 : 1] as const);
    await page.waitForTimeout(120);
    await page.locator('#a').screenshot({ path: join(folder, `${base}-x.png`) });
    note('gp', `${base}-x.png`);
    rmSync(join(folder, `${base}.musicxml`));
  }
  await browser.close();
  writeFileSync(join(folder, 'notes.json'), JSON.stringify(made));
  console.log(`${made.length} sheets in ${folder}`);
}

function truthOf(band: Band): NoteSheet['parts'] {
  return band.parts.filter((p) => p.clef !== 'P').map((p) => ({ name: p.name, clef: p.clef, truth: p.truth }));
}

function score(folder: string, args: string[]): void {
  const flag = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const [k, n] = (flag('--share') ?? '0/1').split('/').map(Number);
  const only = args[0]?.startsWith('--') ? '' : (args[0] ?? '');
  const nets = loadNets();
  const list = (JSON.parse(readFileSync(join(folder, 'notes.json'), 'utf8')) as NoteSheet[]).filter((s) => s.file.includes(only));
  const out: { file: string; kind: string; ms: number; own: NoteTally; say: string[] }[] = [];
  list.forEach((s, i) => {
    if (i % n !== k) return;
    const png = readPng(readFileSync(join(folder, s.file)));
    // --gap 6.5: printed as small as a full page on a screen, with that many pixels between two lines of a staff.
    const gap = Number(flag('--gap') ?? 0);
    const now = gap ? findStaves(inkOf(png.rgba, png.w, png.h)).find((q) => q.lines === 5)!.gap[0] : 0;
    const sized = gap && gap < now ? shrink(png, gap / now) : png;
    const picture = args.includes('--photo') ? photo(sized, new Rng(3000 + i)) : sized;
    const own: NoteTally = { sheets: 1, failed: 0, parts: 0, partsFound: 0, truth: 0, right: 0, extra: 0, bars: 0, barsRight: 0, inTime: 0 };
    const at = performance.now();
    let say: string[];
    try {
      const r = readPicture(inkOf(picture.rgba, picture.w, picture.h), nets);
      const parts = r.notes ? partsOf([r.notes]) : [];
      say = compareParts(s, parts.map((p) => p.heard), parts.map((p) => p.sheet.bars.length), own);
      if (!r.notes) say.unshift(`read as ${r.kind}`);
    } catch (e) {
      say = [(e as Error).message, ...compareParts(s, [], [], own).slice(0, 0)];
      own.failed = 1;
    }
    out.push({ file: s.file, kind: s.kind, ms: performance.now() - at, own, say });
    const f = flag('--json');
    if (f) writeFileSync(f, JSON.stringify(out));
    else console.log(s.file, `${own.right}/${own.truth} notes, ${own.extra} extra, ${own.barsRight}/${own.bars} bars, ${own.inTime} in time, ${(out.at(-1)!.ms / 1000).toFixed(1)} s`, say.slice(0, 6).join(' | '));
  });
}
