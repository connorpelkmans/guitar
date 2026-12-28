import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { scoreTake } from '../src/engine/score';
import { parseLabel } from '../src/engine/labels';
import { decodeWav } from '../src/engine/wav';
import { readZip, writeZip } from '../src/engine/zip';

const dir = mkdtempSync(join(tmpdir(), 'fretcoach-'));
const run = (...args: string[]): string => execFileSync('npx', ['tsx', 'cli/fretcoach.ts', ...args], { encoding: 'utf8' });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('command line', () => {
  it('writes labelled synthetic takes and scores them with the engine the app uses', () => {
    expect(run('synth', dir, '--seed', '1600', '--only', 'chord-C')).toContain('SYNTHETIC');
    const text = run('score', dir, '--all');
    expect(text).toMatch(/SIMULATED takes: 7, \d+ checks/);
    expect(text).not.toContain('REAL takes');
    const label = parseLabel(JSON.parse(readFileSync(join(dir, 'synthetic-chord-C-mute3.json'), 'utf8')));
    const wav = decodeWav(readFileSync(join(dir, label.wav)));
    const direct = scoreTake(label, wav.channels[0], wav.sampleRate);
    for (const c of direct.checks) expect(text).toContain(`${c.what}: expected ${c.expected}, heard ${c.heard}`);
    expect(direct.checks.find((c) => c.what === 'C G string')!.heard).toBe('dead');
  });
  it('scores the ZIP the Test Lab exports, with the same result', () => {
    const names = readdirSync(dir).filter((f) => /\.(wav|json)$/.test(f));
    const zip = join(dir, 'takes.zip');
    writeFileSync(zip, Buffer.concat(writeZip(names.map((name) => ({ name, data: readFileSync(join(dir, name)) })))));
    // Any other program must be able to open it as well.
    expect(execFileSync('python3', ['-I', '-m', 'zipfile', '-t', zip], { encoding: 'utf8' })).toContain('Done testing');
    expect(run('score', zip, '--all')).toBe(run('score', dir, '--all'));
  });
  it('analyses one file', () => {
    expect(run('analyze', join(dir, 'synthetic-chord-C-clean-pick.wav'), '--chord', 'C')).toContain('asked for C x32010');
  });
  it('skips labels it does not understand', () => {
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{"format":"nope"}');
    expect(run('score', bad)).toContain('Skipped bad.json');
  });
});

describe('zip', () => {
  it('gives back what went in, and refuses anything else', () => {
    const files = [{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'b.bin', data: new Uint8Array(3000).map((_, i) => i * 7) }, { name: 'empty', data: new Uint8Array(0) }];
    const back = readZip(Buffer.concat(writeZip(files)));
    expect(back.map((e) => [e.name, [...e.data]])).toEqual(files.map((f) => [f.name, [...f.data]]));
    expect(() => readZip(new Uint8Array(100))).toThrow('Not a ZIP');
  });
});
