/// <reference lib="webworker" />
import { AnalysisSession, type Command, type SessionEvent } from '../engine/session';

type FromMain = { type: 'init'; sampleRate: number; port: MessagePort } | { type: 'command'; command: Command };

let session: AnalysisSession | null = null;
const scope = self as unknown as DedicatedWorkerGlobalScope;

function send(events: SessionEvent[]): void {
  if (events.length === 0) return;
  const transfer = events.flatMap((e) => (e.type === 'captured' ? [e.samples.buffer] : []));
  scope.postMessage(events, transfer);
}

scope.onmessage = (e: MessageEvent<FromMain>) => {
  const m = e.data;
  if (m.type === 'init') {
    session = new AnalysisSession(m.sampleRate, () => performance.now());
    m.port.onmessage = (b: MessageEvent<{ frame: number; block: Float32Array }>) => {
      if (session) send(session.process(b.data.block, b.data.frame));
    };
  } else if (session) {
    session.command(m.command);
  }
};
