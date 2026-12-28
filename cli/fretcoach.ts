/**
 * FretCoach command line. Runs exactly the same detection code as the app.
 *
 *   npm run cli -- analyze take.wav [--chord G] [--channel 1]
 *   npm run cli -- score <export.zip, folder or label.json ...> [--all]
 *                                                        score Test Lab recordings; --all also lists what was right
 *   npm run cli -- synth <folder> [--seed 1] [--only chord-C]
 *                                                        the same prompts, played by the simulated guitar
 *   npm run bench [-- --quick]                           accuracy report on synthetic audio
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { LAB_PROMPTS } from '../src/coach/testlab';
import { analyzeChord } from '../src/engine/chord';
import { findOnsets, measureNoiseFloor } from '../src/engine/calibrate';
import { parseLabel, type TakeLabel } from '../src/engine/labels';
import { CHORDS, STRINGS, chordShape, noteName } from '../src/engine/music';
import { trackNotes } from '../src/engine/notes';
import { genericProfile } from '../src/engine/profile';
import { RingBuffer } from '../src/engine/ring';
import { scoreTake, summarise, type TakeScore } from '../src/engine/score';
import { meets, type Section } from '../src/engine/sim/bench';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { simulateTake } from '../src/engine/sim/labtake';
import { decodeWav, encodeWav } from '../src/engine/wav';
import { readZip } from '../src/engine/zip';
import { SECTION_IDS, runSection } from './sections';

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function readWav(path: string): { samples: Float32Array; sampleRate: number } {
  const wav = decodeWav(readFileSync(path));
  const channel = Number(flag('channel') ?? 1) - 1;
  const samples = wav.channels[channel];
  if (!samples) throw new Error(`${path} has ${wav.channels.length} channel(s), no channel ${channel + 1}`);
  return { samples, sampleRate: wav.sampleRate };
}

function analyze(): void {
  const path = args[1];
  if (!path) throw new Error('Usage: analyze <file.wav> [--chord G] [--channel 1]');
  const { samples, sampleRate } = readWav(path);
  const noise = Math.min(-50, measureNoiseFloor(samples.subarray(0, Math.round(sampleRate * 0.4)), sampleRate));
  console.log(`${basename(path)}: ${(samples.length / sampleRate).toFixed(2)} s at ${sampleRate} Hz, noise about ${noise.toFixed(0)} dBFS`);
  const id = flag('chord');
  if (id) {
    const chord = CHORDS[id];
    if (!chord) throw new Error(`Unknown chord ${id}. Known: ${Object.keys(CHORDS).join(', ')}`);
    const profilePath = flag('profile');
    const profile = profilePath ? parseLabel(JSON.parse(readFileSync(profilePath, 'utf8'))).profile : null;
    const onset = findOnsets(samples, sampleRate, noise)[0];
    if (!onset) return console.log('No strum found.');
    const r = analyzeChord(samples, onset.sample, sampleRate, chord, profile ?? genericProfile(sampleRate));
    console.log(`Strum at ${(onset.sample / sampleRate).toFixed(3)} s, asked for ${id} ${chordShape(chord)}: ${r.status}${profile ? '' : ' (no profile: less reliable)'}`);
    for (const s of r.strings) {
      console.log(`  ${STRINGS[s.string].name.padEnd(6)} fret ${s.fret} ${noteName(s.midi).padEnd(4)} ${s.state.padEnd(10)} chance it is silent ${(s.absent * 100).toFixed(0)}%  level ${s.relativeDb.toFixed(1)} dB`);
    }
    if (r.extras.length) console.log(`  Also heard: ${r.extras.map((x) => x.name).join(', ')}`);
    return;
  }
  for (const e of trackNotes(samples, sampleRate, (c) => new RingBuffer(c), { noiseFloorDb: noise })) {
    const what = e.kind === 'note' ? `${noteName(e.midi).padEnd(4)} ${e.cents >= 0 ? '+' : ''}${e.cents.toFixed(0)} cents` : 'no clear pitch';
    console.log(`  ${e.time.toFixed(3)} s  ${what.padEnd(18)} confidence ${e.confidence.toFixed(2)}  ${e.levelDb.toFixed(0)} dBFS`);
  }
}

interface Take {
  name: string;
  json: string;
  wav: (name: string) => Uint8Array;
}

/** Labels from folders, single files and the ZIP the Test Lab exports. */
function collectTakes(paths: string[]): Take[] {
  return paths.flatMap((p): Take[] => {
    if (statSync(p).isDirectory()) return collectTakes(readdirSync(p).filter((f) => f.endsWith('.json')).sort().map((f) => join(p, f)));
    if (extname(p).toLowerCase() === '.zip') {
      const files = new Map(readZip(readFileSync(p)).filter((e) => !e.name.startsWith('__MACOSX')).map((e) => [basename(e.name), e.method === 0 ? e.data : new Uint8Array(inflateRawSync(e.data))]));
      return [...files].filter(([n]) => n.endsWith('.json')).map(([name, data]) => ({
        name, json: Buffer.from(data).toString('utf8'),
        wav: (n) => {
          const f = files.get(basename(n));
          if (!f) throw new Error(`${basename(p)} has no ${n}`);
          return f;
        },
      }));
    }
    return [{ name: basename(p), json: readFileSync(p, 'utf8'), wav: (n) => readFileSync(join(dirname(p), basename(n))) }];
  });
}

function score(): void {
  const paths = args.slice(1).filter((a) => !a.startsWith('--'));
  if (paths.length === 0) throw new Error('Usage: score <export.zip, folder or label.json ...> [--all]');
  const everything = args.includes('--all');
  const results: TakeScore[] = [];
  for (const take of collectTakes(paths)) {
    let label: TakeLabel;
    let r: TakeScore;
    try {
      label = parseLabel(JSON.parse(take.json));
      const wav = decodeWav(take.wav(label.wav));
      r = scoreTake(label, wav.channels[0], wav.sampleRate);
    } catch (e) {
      console.log(`Skipped ${take.name}: ${(e as Error).message}`);
      continue;
    }
    results.push(r);
    const shown = everything ? r.checks : r.checks.filter((c) => c.verdict !== 'correct');
    console.log(`${label.id} [${label.source}] ${label.prompt}: ${r.checks.length - r.checks.filter((c) => c.verdict !== 'correct').length} of ${r.checks.length} right`);
    for (const c of shown) console.log(`   ${c.verdict.toUpperCase().padEnd(9)} ${c.what}: expected ${c.expected}, heard ${c.heard}`);
  }
  for (const source of ['real', 'simulated', 'unknown'] as const) {
    const own = results.filter((r) => r.source === source);
    if (own.length === 0) continue;
    console.log(`\n${source.toUpperCase()} takes: ${own.length}, ${own.reduce((n, r) => n + r.checks.length, 0)} checks`);
    console.log(`  ${'question'.padEnd(38)}${['right', 'wrong', 'missed', 'unsure'].map((h) => h.padStart(8)).join('')}${'share right'.padStart(14)}`);
    for (const k of summarise(own)) {
      console.log(`  ${k.kind.padEnd(38)}${[k.correct, k.wrong, k.missed, k.uncertain].map((n) => String(n).padStart(8)).join('')}${`${((100 * k.correct) / k.total).toFixed(1)}%`.padStart(14)}`);
    }
    if (source === 'simulated') console.log('  Simulated takes say nothing about a real guitar.');
  }
}

/** Records Test Lab prompts with the simulated guitar: example files, and a check of the whole chain. */
function synth(): void {
  const dir = args[1];
  if (!dir) throw new Error('Usage: synth <folder> [--seed 1] [--only chord-C]');
  mkdirSync(dir, { recursive: true });
  const sampleRate = 48000;
  const guitar = makeGuitar(Number(flag('seed') ?? 1));
  const profile = calibrateSim('modal', guitar, sampleRate);
  const only = flag('only');
  const prompts = LAB_PROMPTS.filter((p) => !only || p.id.startsWith(only));
  prompts.forEach((p, i) => {
    const { label, samples } = simulateTake(p, guitar, profile, sampleRate, guitar.seed * 200 + i);
    label.id = `synthetic-${p.id}`;
    label.wav = `${label.id}.wav`;
    writeFileSync(join(dir, label.wav), encodeWav(samples, sampleRate));
    writeFileSync(join(dir, `${label.id}.json`), JSON.stringify(label));
  });
  console.log(`Wrote ${prompts.length} SYNTHETIC takes to ${dir}`);
}

async function bench(): Promise<void> {
  const quick = args.includes('--quick');
  const only = flag('only');
  const ids = SECTION_IDS.filter((id) => !only || id.includes(only));
  const self = fileURLToPath(import.meta.url);
  const results = new Map<string, Section>();
  const queue = [...ids];
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const text = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, [...process.execArgv, self, 'bench-section', id!, ...(quick ? ['--quick'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
        let out = '';
        child.stdout.on('data', (d: Buffer) => (out += d.toString()));
        child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`Section ${id} failed`))));
      });
      results.set(id, JSON.parse(text) as Section);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, cpus().length)) }, worker));
  const sections = ids.map((id) => results.get(id)!);
  const report = toMarkdown(sections, quick);
  console.log(report);
  if (!quick && !only) {
    const path = join(dirname(self), '..', 'docs', 'ACCURACY.md');
    writeFileSync(path, report);
    console.log(`Saved to ${path}`);
  }
  if (sections.some((s) => s.metrics.some((m) => meets(m) === false))) process.exitCode = 1;
}

function toMarkdown(sections: Section[], quick: boolean): string {
  const lines = [
    '# Measured accuracy (synthetic audio only)',
    '',
    `Generated by \`npm run bench${quick ? ' -- --quick' : ''}\`. Every number comes from simulated guitars whose seeds were never used`,
    'while tuning. **None of this shows how well FretCoach hears a real guitar.** Record takes in the Test Lab for that.',
    '',
  ];
  for (const s of sections) {
    lines.push(`## ${s.title}`, '', '| Measure | Result | Target | |', '| --- | ---: | ---: | --- |');
    for (const m of s.metrics) {
      const ok = meets(m);
      const value = m.unit === '%' ? `${m.value.toFixed(1)}%` : m.unit === 'count' ? m.value.toFixed(1) : `${m.value.toFixed(1)} ${m.unit}`;
      lines.push(`| ${m.name}${m.n ? ` (n=${m.n})` : ''} | ${value} | ${m.target ? `${m.target.op} ${m.target.value}` : ''} | ${ok === null ? '' : ok ? 'met' : '**not met**'} |`);
    }
    lines.push('');
    if (s.notes) lines.push(s.notes, '');
  }
  return lines.join('\n');
}

async function main(): Promise<void> {
  if (command === 'analyze') analyze();
  else if (command === 'score') score();
  else if (command === 'synth') synth();
  else if (command === 'bench') await bench();
  else if (command === 'bench-section') process.stdout.write(JSON.stringify(runSection(args[1], args.includes('--quick'))));
  else {
    const file = fileURLToPath(import.meta.url);
    const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
    console.log(text.slice(text.indexOf('/**') + 3, text.indexOf('*/')).replace(/^ \* ?/gm, ''));
    process.exitCode = command ? 1 : 0;
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
