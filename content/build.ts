/** Writes src/charts/*.json from the pieces in this folder. `npm run charts` */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateChart, type Chart } from '../src/engine/chart';
import { pieces } from './pieces';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/charts');

/** One bar per line, so changes are easy to read. */
export function print(chart: Chart): string {
  const { bars, ...head } = chart;
  const top = JSON.stringify(head, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]').slice(0, -2);
  return `${top},\n  "bars": [\n${bars.map((b) => `    ${JSON.stringify(b)}`).join(',\n')}\n  ]\n}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(dir, { recursive: true });
  let failed = 0;
  const seen = new Set<string>();
  for (const chart of pieces) {
    const problems = validateChart(chart);
    for (const p of problems) console.error(`${chart.id}${p.bar === null ? '' : ` bar ${p.bar + 1}`}: ${p.message}`);
    failed += problems.length;
    if (seen.has(chart.id)) throw new Error(`Two pieces are called ${chart.id}`);
    seen.add(chart.id);
    writeFileSync(join(dir, `${chart.id}.json`), print(chart));
  }
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json') || seen.has(f.slice(0, -5))) continue;
    // Only ever tidy up charts this script made itself.
    if (JSON.parse(readFileSync(join(dir, f), 'utf8')).composer === 'FretCoach') rmSync(join(dir, f));
    else console.warn(`Left ${f} alone: not made by this script`);
  }
  console.log(`${pieces.length} charts, ${failed} problems`);
  if (failed) process.exit(1);
}
