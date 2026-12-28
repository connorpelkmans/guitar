/** Reads a file with alphaTab (MPL-2.0), fetched only when it's needed. Nothing leaves this computer. */
import type { model } from '@coderline/alphatab';

export const FILE_TYPES = '.gp,.gp3,.gp4,.gp5,.gpx,.gp7,.gp8,.xml,.musicxml,.mxl';
const MAX_BYTES = 20 * 1024 * 1024;

export async function readScore(bytes: Uint8Array): Promise<model.Score> {
  if (bytes.length === 0) throw new Error('That file is empty.');
  if (bytes.length > MAX_BYTES) throw new Error('That file is over 20 MB. Guitar Pro and MusicXML files are much smaller.');
  const { importer, Settings, LogLevel } = await import('@coderline/alphatab/core');
  const settings = new Settings();
  settings.core.logLevel = LogLevel.None;
  try {
    return importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  } catch {
    throw new Error('I can’t read that file. Guitar Pro (.gp, .gp3–.gp5, .gpx) and MusicXML (.musicxml, .xml, .mxl) work.');
  }
}
