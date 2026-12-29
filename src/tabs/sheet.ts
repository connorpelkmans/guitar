/**
 * A tab sheet as it was read, before it becomes a playable chart. Text files, PDFs and photos all end up here.
 * Positions are in whatever the source counts in (characters or pixels); only their proportions matter.
 */
import type { TuneAs } from '../app/importer/strings';
import type { PathId } from '../engine/chart';
import type { Timed } from './voices';

export interface NoteMarks {
  hammer?: boolean;
  pull?: boolean;
  slide?: boolean;
  /** Semitones. */
  bend?: number;
  vibrato?: boolean;
  palmMute?: boolean;
  letRing?: boolean;
}

export interface Box {
  /** Which picture or page it is on, from 0. */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetNote extends NoteMarks {
  /** 1 = top line. */
  line: number;
  fret: number;
  dead?: boolean;
  /** Left edge and width. */
  x: number;
  w: number;
  /** Length in beats, where the sheet says so for this very note. */
  len?: number;
  /** Row of the text it was read from. */
  row?: number;
  /** Set when this deserves a second look: why, in words for the player. */
  doubt?: string;
  box?: Box;
}

/** What the sheet itself says about when something is played. */
export interface RhythmHint {
  x: number;
  /** Length in beats. */
  len?: number;
  /** Beats from the start of the bar. */
  at?: number;
  /** Stems, flags and dots leave a few possibilities: length in beats, and what choosing it costs. */
  options?: [len: number, cost: number][];
  /** A stem without a number: the note before it goes on for this long. */
  held?: boolean;
}

/** The same bar on the staff of ordinary notes above the tab: when things are played, but not on which string. */
export interface NotesAbove {
  events: (Timed & { /** Middle of the heads. */ head: number; held?: boolean })[];
  /** Anything closer than this stands above each other. */
  apart: number;
}

export interface SheetBar {
  x0: number;
  x1: number;
  notes: SheetNote[];
  chords: { name: string; x: number }[];
  section?: string;
  lyric?: string;
  meter?: [number, number];
  rhythm?: RhythmHint[];
  above?: NotesAbove;
  /** The picture begins or ends in the middle of this bar, as screenshots of a scrolling tab do. */
  cut?: { start?: boolean; end?: boolean };
  /** First bar of a printed line: the clef pushes its notes to the right. */
  head?: boolean;
  /** Printed under the melody of a singer, which decides where the notes stand: the spacing says little about their rhythm. */
  loose?: boolean;
  repeatStart?: boolean;
  /** Times played in all, where the repeat ends. */
  repeatEnd?: number;
  /** Bit 0 = first ending. */
  endings?: number;
  box?: Box;
  /** Row of the text its top line is on. */
  row?: number;
  /** Set by the player: what is played when, in beats. Replaces anything worked out from the spacing. */
  fixed?: { at: number; notes: SheetNote[] }[];
}

export interface Sheet {
  title?: string;
  artist?: string;
  bpm?: number;
  meter?: [number, number];
  /** MIDI notes of the lines, top to bottom. Missing = standard. */
  tuning?: number[];
  capo?: number;
  /** Typed tabs give every character the same width, printed ones give long notes less than their share. */
  spacing: 'even' | 'engraved';
  bars: SheetBar[];
  /** Things worth telling the player, in full sentences. */
  remarks: string[];
  /** The text it was read from, line by line, for typed tabs and pictures of them. */
  text?: string[];
}

export interface ChartOptions {
  id: string;
  path: PathId;
  title?: string;
  bpm?: number;
  meter?: [number, number];
  /** Retune as little as possible (the default), or like the recording. */
  tuneAs?: TuneAs;
}

/** Nothing usable was found; the message says why and what to do. */
export class SheetError extends Error {}

export { STANDARD_LINES } from '../engine/tuning';

/** What an instrument with this many strings is usually tuned to, thinnest string first. */
export const USUAL: Record<number, readonly number[]> = {
  4: [43, 38, 33, 28], 5: [43, 38, 33, 28, 23], 6: [64, 59, 55, 50, 45, 40], 7: [64, 59, 55, 50, 45, 40, 35], 8: [64, 59, 55, 50, 45, 40, 35, 30],
};
