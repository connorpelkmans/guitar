/** Built-in charts, plus the ones the player imported (kept in IndexedDB on this computer). */
import { useEffect, useState } from 'react';
import type { PathItem } from '../coach/lessons';
import { itemById } from '../coach/lessons';
import type { Chart } from '../engine/chart';
import { storage } from './storage';

const files = import.meta.glob<Chart>('../charts/*.json', { import: 'default' });

export async function loadChart(id: string): Promise<Chart | null> {
  const file = files[`../charts/${id}.json`];
  if (file) return file();
  const own = (await storage.imports()).find((i) => i.id === id);
  return (own?.chart as Chart | undefined) ?? null;
}

/** Imported pieces behave like songs of the path they were put in. */
export const itemFor = (chart: Chart): PathItem =>
  itemById(chart.id) ?? {
    id: chart.id, path: chart.path, kind: 'song', title: chart.title, goal: chart.about ?? (chart.composer || 'Imported'), how: [], type: 'chart', pass: { score: 70, speed: 70 }, speed: 70,
  };

export function useChart(id: string): Chart | null | undefined {
  const [chart, setChart] = useState<{ id: string; chart: Chart | null }>();
  useEffect(() => {
    let live = true;
    void loadChart(id).then((c) => live && setChart({ id, chart: c }));
    return () => {
      live = false;
    };
  }, [id]);
  return chart?.id === id ? chart.chart : undefined;
}
