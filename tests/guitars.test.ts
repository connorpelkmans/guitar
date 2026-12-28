/** The guitar models: real proportions, and every paint job on every model. */
import { describe, expect, it } from 'vitest';
import { buildGuitar } from '../src/ui/stage3d/guitars/build';
import { boardWidth, fretX, outlineOf, stringCount, stringY, stringZ, topZ } from '../src/ui/stage3d/guitars/layout';
import { BASSES, defaultChoice, MODELS, modelOf, validChoice } from '../src/ui/stage3d/guitars/models';
import { area, depth } from '../src/ui/stage3d/guitars/outline';
import { PAINTS, paintOf, swatch } from '../src/ui/stage3d/guitars/paint';
import { SLOTS, shapeGuitar } from '../src/ui/stage3d/guitars/shape';
import { STAGE_DEFAULTS } from '../src/ui/stage3d/settings';

const all = [...MODELS, ...BASSES];

describe('guitar models', () => {
  it('offers a wall full of different guitars', () => {
    expect(MODELS.filter((m) => m.family !== 'Acoustic').length).toBeGreaterThanOrEqual(14);
    expect(MODELS.filter((m) => m.family === 'Acoustic').length).toBeGreaterThanOrEqual(1);
    expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
    expect(new Set(all.map((m) => m.name)).size).toBe(all.length);
    for (const m of all) {
      expect(m.paints.length, m.name).toBeGreaterThanOrEqual(8);
      expect(new Set(m.paints).size).toBe(m.paints.length);
      for (const p of m.paints) expect(PAINTS.some((q) => q.id === p), `${m.name}: ${p}`).toBe(true);
      expect(m.inspired).toMatch(/^Inspired by .+\.$/);
    }
  });
  it('uses no brand names', () => {
    const brands = /fender|gibson|stratocaster|telecaster|les paul|\bsg\b|ibanez|gretsch|rickenbacker|epiphone|martin|taylor|\bprs\b|jackson|esp\b|squier|jazzmaster|jaguar|mustang|explorer|flying v|firebird|strandberg|steinberger|music ?man|stingray|casino|warlock/i;
    for (const m of all) expect(`${m.name} ${m.inspired} ${m.about}`).not.toMatch(brands);
    for (const p of PAINTS) expect(p.name).not.toMatch(brands);
  });
  it('spaces frets the way every fretted instrument does', () => {
    for (const m of all) {
      expect(fretX(m.scale, 0)).toBe(m.scale);
      expect(fretX(m.scale, 12)).toBeCloseTo(m.scale / 2, 6);
      for (let f = 1; f <= m.frets; f++) {
        const [a, b] = [fretX(m.scale, f - 1), fretX(m.scale, f)];
        expect(b / a).toBeCloseTo(2 ** (-1 / 12), 9);
      }
      expect(m.frets).toBeGreaterThanOrEqual(19);
      expect(m.frets).toBeLessThanOrEqual(24);
      expect(m.scale).toBeGreaterThan(560);
      expect(m.scale).toBeLessThan(880);
    }
  });
  it('runs the strings from bridge to nut, over the board and over the top', () => {
    for (const m of all) {
      const { strings } = shapeGuitar(m, defaultChoice(m.id));
      const n = stringCount(m);
      expect(strings.length, m.name).toBe(n);
      const line = outlineOf(m);
      strings.forEach((s, i) => {
        expect(s.nut[0]).toBeCloseTo(m.scale, -1);
        expect(Math.abs(s.bridge[0])).toBeLessThan(12);
        for (let x = 5; x < m.scale; x += 13) {
          const y = stringY(m, i, x);
          if (x > m.scale * 0.45) expect(Math.abs(y), `${m.name} string ${i} at ${x}`).toBeLessThan(boardWidth(m, x) / 2);
          const d = depth(line, x, y);
          if (d > 0) expect(stringZ(m, x), `${m.name} above the top at ${x}`).toBeGreaterThan(topZ(m, x, y, d));
          if (i > 0) expect(stringY(m, i - 1, x)).toBeGreaterThan(y);
        }
      });
      // 7 mm or more between strings at the nut, about 10 at the bridge.
      expect(stringY(m, 0, m.scale) - stringY(m, 1, m.scale)).toBeGreaterThan(6.3);
      expect(stringY(m, 0, 0) - stringY(m, 1, 0)).toBeGreaterThan(9.5);
    }
  });
  it('has bodies of believable size', () => {
    for (const m of all) {
      const line = outlineOf(m);
      const xs = line.map((p) => p[0]);
      const ys = line.map((p) => p[1]);
      const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      expect(w, m.name).toBeGreaterThan(300);
      expect(w, m.name).toBeLessThan(580);
      expect(h, m.name).toBeGreaterThan(220);
      expect(h, m.name).toBeLessThan(460);
      expect(Math.abs(area(line)) / (w * h), m.name).toBeGreaterThan(0.38);
    }
  });
  it('builds clean meshes: whole numbers of triangles, nothing missing, not too heavy', () => {
    for (const m of all) {
      const { parts } = shapeGuitar(m, defaultChoice(m.id));
      let triangles = 0;
      for (const s of SLOTS) {
        const { pos, nor, uv } = parts[s];
        expect(pos.length % 9).toBe(0);
        expect(nor.length).toBe(pos.length);
        expect(uv.length).toBe((pos.length / 3) * 2);
        expect(pos.every(Number.isFinite) && nor.every(Number.isFinite) && uv.every(Number.isFinite), `${m.name} ${s}`).toBe(true);
        triangles += pos.length / 9;
      }
      for (const s of ['front', 'side', 'back', 'neck', 'board', 'fret'] as const) expect(parts[s].pos.length, `${m.name} ${s}`).toBeGreaterThan(0);
      expect(triangles, m.name).toBeLessThan(50000);
    }
  });
  it('builds in every paint, with every kind of metal and pickguard', () => {
    let built = 0;
    for (const m of all) {
      const base = defaultChoice(m.id);
      const choices = [
        ...m.paints.map((paint) => ({ ...base, paint })),
        ...m.hardware.map((hardware) => ({ ...base, hardware })),
        ...(m.guard?.kinds ?? []).map((guard) => ({ ...base, guard })),
      ];
      for (const c of choices) {
        const b = buildGuitar(c, 32);
        expect(b.group.children.length, `${m.name} ${c.paint}`).toBeGreaterThan(5);
        b.dispose();
        built++;
      }
    }
    expect(built).toBeGreaterThan(300);
  });
  it('describes each paint with a name and a swatch', () => {
    for (const p of PAINTS) {
      expect(swatch(p)).toMatch(/#[0-9a-f]{6}/i);
      expect(p.name).toMatch(/^[A-Z]/);
    }
    expect(new Set(PAINTS.map((p) => p.id)).size).toBe(PAINTS.length);
  });
  it('repairs a stored choice it does not know', () => {
    expect(validChoice(null).model).toBe('meridian');
    expect(validChoice({ model: 'regent', paint: 'gone', hardware: 'gold', guard: 'white' })).toEqual({ ...defaultChoice('regent'), hardware: 'gold' });
    expect(validChoice(STAGE_DEFAULTS.guitar)).toEqual(STAGE_DEFAULTS.guitar);
    expect(paintOf(STAGE_DEFAULTS.guitar.paint).id).toBe(STAGE_DEFAULTS.guitar.paint);
    expect(modelOf('nothing').id).toBe(MODELS[0].id);
  });
});
