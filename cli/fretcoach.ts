/**
 * FretCoach command line. Runs exactly the same detection code as the app.
 *
 *   npm run cli -- analyze take.wav [--chord G] [--channel 1]
 *   npm run cli -- score <folder or label.json ...>      score Test Lab exports
 *   npm run cli -- synth <folder>                        write labelled synthetic takes
 *   npm run bench [-- --quick]                           accuracy report on synthetic audio
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeChord } from '../src/engine/chord';
import { findOnsets, measureNoiseFloor } from '../src/engine/calibrate';
import { LABEL_FORMAT, LABEL_VERSION, parseLabel, type TakeLabel } from '../src/engine/labels';
import { CHORDS, STRINGS, chordShape, chordStrings, noteName } from '../src/engine/music';
import { trackNotes } from '../src/engine/notes';
import { genericProfile } from '../src/engine/profile';
import { RingBuffer } from '../src/engine/ring';
import { Rng } from '../src/engine/rng';
import { scoreTake, type TakeScore } from '../src/engine/score';
import { meets, type Section } from '../src/engine/sim/bench';
import { calibrateSim, render, strum } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { decodeWav, encodeWav } from '../src/engine/wav';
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

function collectLabels(paths: string[]): string[] {
  return paths.flatMap((p) => {
    if (statSync(p).isDirectory()) return readdirSync(p).filter((f) => f.endsWith('.json')).map((f) => join(p, f));
    return [p];
  });
}

function score(): void {
  const paths = args.slice(1).filter((a) => !a.startsWith('--'));
  if (paths.length === 0) throw new Error('Usage: score <folder or label.json ...>');
  const results: TakeScore[] = [];
  for (const file of collectLabels(paths)) {
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const labels = Array.isArray(json) ? json : [json];
    for (const raw of labels) {
      let label: TakeLabel;
      try {
        label = parseLabel(raw);
      } catch (e) {
        console.log(`Skipped ${basename(file)}: ${(e as Error).message}`);
        continue;
      }
      const { samples, sampleRate } = readWav(join(dirname(file), label.wav));
      const r = scoreTake(label, samples, sampleRate);
      results.push(r);
      console.log(`${label.id} [${label.source}] ${label.prompt}`);
      for (const c of r.checks) console.log(`   ${c.verdict.toUpperCase().padEnd(9)} ${c.what}: expected ${c.expected}, heard ${c.heard}`);
    }
  }
  for (const source of ['real', 'simulated', 'unknown'] as const) {
    const checks = results.filter((r) => r.source === source).flatMap((r) => r.checks);
    if (checks.length === 0) continue;
    const n = (v: string): number => checks.filter((c) => c.verdict === v).length;
    console.log(
      `\n${source.toUpperCase()} takes: ${checks.length} checks, ${n('correct')} correct (${((100 * n('correct')) / checks.length).toFixed(1)}%), ` +
        `${n('wrong')} wrong, ${n('missed')} missed, ${n('uncertain')} uncertain`,
    );
  }
}

function synth(): void {
  const dir = args[1];
  if (!dir) throw new Error('Usage: synth <folder>');
  mkdirSync(dir, { recursive: true });
  const sampleRate = 48000;
  const guitar = makeGuitar(Number(flag('seed') ?? 1));
  const profile = calibrateSim('modal', guitar, sampleRate);
  const rng = new Rng(guitar.seed);
  let count = 0;
  for (const chord of Object.values(CHORDS)) {
    for (const dead of [null, ...chordStrings(chord)]) {
      const id = `synthetic-${chord.id}-${dead === null ? 'clean' : `string${6 - dead}-muted`}`;
      const notes = strum({ chord, dead: dead === null ? [] : [dead] }, 0.6, rng);
      writeFileSync(join(dir, `${id}.wav`), encodeWav(render('modal', guitar, notes, sampleRate, 2.4, count + 1), sampleRate));
      const label: TakeLabel = {
        format: LABEL_FORMAT, version: LABEL_VERSION, id,
        prompt: dead === null ? `${chord.id} chord, clean` : `${chord.id} chord, ${STRINGS[dead].name} string muted`,
        attack: 'pick', expect: { kind: 'chord', chord: chord.id, frets: [...chord.frets], dead: dead === null ? [] : [dead] },
        wav: `${id}.wav`, sampleRate, recordedAt: new Date().toISOString(), source: 'simulated', profile,
        notes: 'SYNTHETIC audio from the FretCoach simulator',
      };
      writeFileSync(join(dir, `${id}.json`), JSON.stringify(label));
      count++;
    }
  }
  console.log(`Wrote ${count} SYNTHETIC takes to ${dir}`);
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
