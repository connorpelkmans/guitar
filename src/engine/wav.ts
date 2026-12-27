/** Minimal WAV reader/writer (mono out, any channel in). */
export interface WavData {
  sampleRate: number;
  channels: Float32Array[];
}

export function encodeWav(samples: Float32Array, sampleRate: number, bits: 16 | 24 | 32 = 32): Uint8Array<ArrayBuffer> {
  const bytes = bits / 8;
  const buf = new ArrayBuffer(44 + samples.length * bytes);
  const v = new DataView(buf);
  const text = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * bytes, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, bits === 32 ? 3 : 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * bytes, true);
  v.setUint16(32, bytes, true);
  v.setUint16(34, bits, true);
  text(36, 'data');
  v.setUint32(40, samples.length * bytes, true);
  let o = 44;
  for (const raw of samples) {
    if (bits === 32) v.setFloat32(o, raw, true);
    else {
      const x = Math.max(-1, Math.min(1, raw));
      if (bits === 16) v.setInt16(o, Math.round(x * 32767), true);
      else {
        const n = Math.round(x * 8388607);
        v.setUint8(o, n & 255);
        v.setUint8(o + 1, (n >> 8) & 255);
        v.setUint8(o + 2, (n >> 16) & 255);
      }
    }
    o += bytes;
  }
  return new Uint8Array(buf);
}

export function decodeWav(data: Uint8Array): WavData {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tag = (o: number): string => String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3]);
  if (data.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  let o = 12;
  while (o + 8 <= data.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    const body = o + 8;
    if (id === 'fmt ') {
      format = v.getUint16(body, true);
      channels = v.getUint16(body + 2, true);
      sampleRate = v.getUint32(body + 4, true);
      bits = v.getUint16(body + 14, true);
      if (format === 0xfffe && size >= 26) format = v.getUint16(body + 24, true);
    } else if (id === 'data') {
      if (!channels) throw new Error('WAV data before format');
      const bytes = bits / 8;
      const frames = Math.floor(Math.min(size, data.length - body) / (bytes * channels));
      const out = Array.from({ length: channels }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < channels; c++) {
          const p = body + (i * channels + c) * bytes;
          let x: number;
          if (format === 3 && bits === 32) x = v.getFloat32(p, true);
          else if (format === 1 && bits === 16) x = v.getInt16(p, true) / 32768;
          else if (format === 1 && bits === 24) x = ((v.getInt8(p + 2) << 16) | (v.getUint8(p + 1) << 8) | v.getUint8(p)) / 8388608;
          else if (format === 1 && bits === 32) x = v.getInt32(p, true) / 2147483648;
          else throw new Error(`Unsupported WAV format ${format}/${bits} bit`);
          out[c][i] = x;
        }
      }
      return { sampleRate, channels: out };
    }
    o = body + size + (size & 1);
  }
  throw new Error('WAV file has no audio data');
}
