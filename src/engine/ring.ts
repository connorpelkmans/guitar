/** Ring buffer addressed by absolute sample number since the stream started. */
export class RingBuffer {
  private readonly data: Float32Array;
  /** Absolute index of the next sample to be written. */
  end = 0;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity);
  }

  write(block: ArrayLike<number>): void {
    for (let i = 0; i < block.length; i++) this.data[(this.end + i) % this.capacity] = block[i];
    this.end += block.length;
  }

  get start(): number {
    return Math.max(0, this.end - this.capacity);
  }

  /** Copy of [from, from + length). Samples outside the buffer read as silence. */
  read(from: number, length: number): Float32Array {
    const out = new Float32Array(length);
    const lo = Math.max(from, this.start);
    const hi = Math.min(from + length, this.end);
    for (let i = lo; i < hi; i++) out[i - from] = this.data[i % this.capacity];
    return out;
  }
}
