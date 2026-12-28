// Runs on the audio thread. Splits channels without mixing them, sends the chosen one to the analysis
// worker and reports the peak of every channel so the player can see which input the guitar is on.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channel = 0;
    this.size = 256;
    this.buffer = new Float32Array(this.size);
    this.fill = 0;
    this.frame = -1;
    this.peaks = new Float32Array(32);
    this.channels = 0;
    this.nextPeaks = 0;
    this.out = null;
    this.port.onmessage = (e) => {
      if (e.data.port) this.out = e.data.port;
      if (typeof e.data.channel === 'number') this.channel = e.data.channel;
    };
  }

  process(inputs) {
    const input = inputs[0];
    const n = input.length > 0 ? input[0].length : 128;
    if (input.length > this.channels) this.channels = input.length;
    for (let c = 0; c < input.length && c < 32; c++) {
      const x = input[c];
      let p = this.peaks[c];
      for (let i = 0; i < x.length; i++) {
        const v = x[i] < 0 ? -x[i] : x[i];
        if (v > p) p = v;
      }
      this.peaks[c] = p;
    }
    const source = input[this.channel];
    // A block has to be one piece: after a gap of the browser's making, start a new one.
    if (this.fill > 0 && currentFrame > this.frame + this.fill) this.fill = 0;
    if (this.fill === 0) this.frame = currentFrame;
    for (let i = 0; i < n; i++) this.buffer[this.fill++] = source ? source[i] : 0;
    if (this.fill >= this.size) {
      if (this.out) this.out.postMessage({ frame: this.frame, block: this.buffer }, [this.buffer.buffer]);
      this.buffer = new Float32Array(this.size);
      this.fill = 0;
    }
    if (currentFrame >= this.nextPeaks) {
      this.nextPeaks = currentFrame + sampleRate * 0.08;
      this.port.postMessage({ peaks: Array.from(this.peaks.subarray(0, Math.max(1, this.channels))), channels: input.length });
      this.peaks.fill(0);
      this.channels = input.length;
    }
    return true;
  }
}
registerProcessor('capture-processor', CaptureProcessor);
