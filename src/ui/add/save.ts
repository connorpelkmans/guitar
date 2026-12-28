import { storage } from '../../app/storage';
import type { Chart, PathId } from '../../engine/chart';
import { go } from '../route';
import { titleCase } from '../title';

export async function saveAndPlay(chart: Chart, path: PathId): Promise<void> {
  await storage.saveImport({ id: chart.id, path, chart: { ...chart, path }, addedAt: new Date().toISOString() });
  go(`/play/${chart.id}`);
}

export const newId = (): string => `own-${crypto.randomUUID()}`;

/** "my_song-final (2)" → "My Song Final". */
export const titleFromName = (name: string): string => titleCase(name.replace(/[_-]+/g, ' ').replace(/\(\d+\)/g, '').replace(/\s+/g, ' ').trim()) || 'My Song';

export const barList = (bars: readonly number[]): string => {
  if (bars.length === 0) return '';
  const shown = bars.slice(0, 8).join(', ');
  return ` (bar${bars.length > 1 ? 's' : ''} ${shown}${bars.length > 8 ? ` and ${bars.length - 8} more` : ''})`;
};
