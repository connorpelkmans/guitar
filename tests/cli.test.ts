import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { scoreTake } from '../src/engine/score';
import { parseLabel } from '../src/engine/labels';
import { decodeWav } from '../src/engine/wav';

const dir = mkdtempSync(join(tmpdir(), 'fretcoach-'));
const run = (...args: string[]): string => execFileSync('npx', ['tsx', 'cli/fretcoach.ts', ...args], { encoding: 'utf8' });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('command line', () => {
  it('writes labelled synthetic takes and scores them with the engine the app uses', () => {
    expect(run('synth', dir, '--seed', '1600')).toContain('SYNTHETIC');
    const text = run('score', dir);
    expect(text).toMatch(/SIMULATED takes: \d+ checks/);
    expect(text).not.toContain('REAL takes');
    const label = parseLabel(JSON.parse(readFileSync(join(dir, 'synthetic-C-string3-muted.json'), 'utf8')));
    const wav = decodeWav(readFileSync(join(dir, label.wav)));
    const direct = scoreTake(label, wav.channels[0], wav.sampleRate);
    for (const c of direct.checks) expect(text).toContain(`${c.what}: expected ${c.expected}, heard ${c.heard}`);
    expect(direct.checks.find((c) => c.what === 'C G string')!.heard).toBe('dead');
  });
  it('analyses one file', () => {
    expect(run('analyze', join(dir, 'synthetic-G-clean.wav'), '--chord', 'G')).toContain('asked for G 320003');
  });
  it('skips labels it does not understand', () => {
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{"format":"nope"}');
    expect(run('score', bad)).toContain('Skipped bad.json');
  });
});
