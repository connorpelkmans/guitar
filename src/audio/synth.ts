/** A small one-voice synth for Echo mode. */
export const SYNTH_SOUNDS = { lead: 'Soft Lead', organ: 'Organ', bass: 'Synth Bass' } as const;
export type SynthSound = keyof typeof SYNTH_SOUNDS;

const RECIPES: Record<SynthSound, { waves: [type: OscillatorType, ratio: number, gain: number][]; cutoff: number; attack: number; release: number; level: number }> = {
  lead: { waves: [['sawtooth', 1, 0.5], ['sawtooth', 1.004, 0.5]], cutoff: 5, attack: 0.008, release: 0.12, level: 0.3 },
  organ: { waves: [['sine', 1, 0.6], ['sine', 2, 0.4], ['sine', 3, 0.25], ['sine', 4, 0.12]], cutoff: 14, attack: 0.006, release: 0.05, level: 0.34 },
  bass: { waves: [['square', 1, 0.45], ['sine', 1, 0.6]], cutoff: 3.2, attack: 0.004, release: 0.08, level: 0.42 },
};

export class Synth {
  private voice: { oscillators: OscillatorNode[]; gain: GainNode; release: number } | null = null;
  sound: SynthSound = 'lead';
  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode) {}

  on(midi: number, velocity: number): void {
    this.off();
    const r = RECIPES[this.sound];
    const hz = 440 * Math.pow(2, (midi - 69) / 12);
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(r.level * (0.35 + (0.65 * velocity) / 127), now + r.attack);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(12000, hz * r.cutoff + 500);
    filter.connect(gain).connect(this.out);
    const oscillators = r.waves.map(([type, ratio, level]) => {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.value = hz * ratio;
      const g = this.ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(filter);
      o.start(now);
      return o;
    });
    this.voice = { oscillators, gain, release: r.release };
  }

  off(): void {
    const v = this.voice;
    if (!v) return;
    this.voice = null;
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, v.release / 3);
    for (const o of v.oscillators) o.stop(now + v.release * 2);
  }
}
