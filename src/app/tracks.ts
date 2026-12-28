/** Own recordings that belong to pieces: opened once, kept for the piece in use. */
import { useEffect, useState } from 'react';
import { Recording } from '../audio/recording';
import type { StoredTrack } from './storage';
import { storage } from './storage';
import { audio, useInputStatus } from './state';

export interface OpenTrack {
  stored: StoredTrack;
  recording: Recording;
}

let kept: { file: Blob; id: string; recording: Recording } | null = null;

/** Decodes a file, or hands back the one that is open already. */
export async function openRecording(id: string, file: Blob, version = ''): Promise<Recording> {
  const key = `${id} ${version}`;
  if (kept && (kept.file === file || (version && kept.id === key))) return kept.recording;
  if (!audio.ctx) throw new Error('Start listening to your guitar first.');
  const recording = await Recording.open(audio.ctx, file);
  kept?.recording.close();
  kept = { file, id: key, recording };
  return recording;
}

/** The recording of a piece: undefined while it opens, null when there is none. */
export function useTrack(id: string): { track: OpenTrack | null | undefined; use: (on: boolean) => void } {
  const listening = useInputStatus().state === 'on';
  const [track, setTrack] = useState<{ id: string; track: OpenTrack | null }>();
  useEffect(() => {
    let live = true;
    const open = async (): Promise<OpenTrack | null> => {
      const stored = await storage.track(id);
      return stored && listening ? { stored, recording: await openRecording(id, stored.data, stored.addedAt) } : null;
    };
    open().catch((e: unknown) => {
      console.warn('Recording:', e);
      return null;
    }).then((t) => live && setTrack({ id, track: t }));
    return () => {
      live = false;
    };
  }, [id, listening]);
  const use = (on: boolean): void => {
    const now = track?.track;
    if (!now) return;
    const stored = { ...now.stored, on };
    setTrack({ id, track: { ...now, stored } });
    void storage.saveTrack(stored);
  };
  return { track: track?.id === id ? track.track : undefined, use };
}
