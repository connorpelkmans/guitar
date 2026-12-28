/** What kind of file is this? Looks inside; names are often wrong. */
export type FileKind = 'score' | 'pdf' | 'picture' | 'text' | 'rtf' | 'word' | 'empty' | { cannot: string };

const starts = (b: Uint8Array, text: string, at = 0): boolean => [...text].every((c, i) => b[at + i] === c.charCodeAt(0));
const has = (b: Uint8Array, text: string, within: number): boolean => {
  const end = Math.min(b.length - text.length, within);
  for (let i = 0; i <= end; i++) if (starts(b, text, i)) return true;
  return false;
};

export function detect(b: Uint8Array, name = ''): FileKind {
  if (b.length === 0) return 'empty';
  if (has(b, '%PDF-', 1024)) return 'pdf';
  if (starts(b, '\x89PNG') || starts(b, '\xff\xd8\xff') || starts(b, 'GIF8') || starts(b, 'BM') || (starts(b, 'RIFF') && starts(b, 'WEBP', 8))) return 'picture';
  if (starts(b, 'ftyp', 4)) return /heic|heix|hevc|mif1|msf1/.test(String.fromCharCode(...b.subarray(8, 24))) ? { cannot: 'This photo is in Apple’s HEIC format, which Chrome can’t open. Open it on your phone or Mac, export it as JPEG, or take a screenshot of it, and add that.' } : starts(b, 'avif', 8) ? 'picture' : { cannot: 'That’s a video or audio file. I need the tab as a file, a picture or text.' };
  if (starts(b, 'MThd')) return { cannot: 'MIDI files don’t say which string and fret to play. A Guitar Pro or MusicXML file of the song does.' };
  if (starts(b, 'ptab')) return { cannot: 'This is a Power Tab file, which I can’t read. The free program MuseScore can open some of these; save it as MusicXML there and add that.' };
  if (starts(b, 'TGFILE') || starts(b, '\x00\x0eT\x00u\x00x') || (starts(b, 'PK') && /\.tg$/i.test(name))) return { cannot: 'This is a TuxGuitar file. Open it in TuxGuitar and save it as Guitar Pro 5 (.gp5). I can read that.' };
  if (starts(b, 'II*\0') || starts(b, 'MM\0*')) return { cannot: 'Chrome can’t open TIFF pictures. Save it as PNG or JPEG and add that.' };
  if (starts(b, '\xd0\xcf\x11\xe0')) return { cannot: 'This is an old Word file (.doc). Save it as PDF or .docx, or copy the tab and paste it here.' };
  if (starts(b, 'PK')) return has(b, 'word/', Math.min(b.length, 200000)) ? 'word' : has(b, 'content.opf', b.length) || has(b, 'epub', 200) ? { cannot: 'That’s an e-book. Take a screenshot of the page with the tab and add that.' } : 'score';
  if (starts(b, 'BCFZ') || starts(b, 'BCFS') || has(b, 'FICHIER GUITAR PRO', 8) || has(b, 'CLIPBOARD GUITAR PRO', 8)) return 'score';
  if (starts(b, '{\\rtf')) return 'rtf';
  const head = decodeText(b.subarray(0, 4000));
  if (/<score-(partwise|timewise)|<!DOCTYPE score-/i.test(head)) return 'score';
  if (/<svg[\s>]/i.test(head) && !/<html/i.test(head)) return 'picture';
  if (/^\s*<\?xml/.test(head) && !/<html/i.test(head)) return /museScore/i.test(head) ? { cannot: 'This is a MuseScore file. Open it in MuseScore, choose File, Export, and save it as MusicXML. I can read that.' } : 'score';
  let odd = 0;
  for (const c of head) if (c < ' ' && !'\n\r\t\f'.includes(c)) odd++;
  if (odd > head.length * 0.02) return { cannot: 'I don’t know this kind of file. I can read Guitar Pro, MusicXML, PDF, pictures and text.' };
  return 'text';
}

/** UTF-8, UTF-16 with a mark at the start, or the old Windows alphabet. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    // A cut-off character at the end is fine.
    return new TextDecoder('utf-8', { fatal: true }).decode(b, { stream: true });
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

/** Plain text of an RTF file. */
export function rtfText(source: string): string {
  let s = source.replace(/\{\\\*?\\?(fonttbl|colortbl|stylesheet|info|generator|pict|listtable|listoverridetable|expandedcolortbl)(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g, '');
  // A line break ends a control word, like a space does; anywhere else it means nothing.
  s = s.replace(/(\\[a-z]+-?\d*)\r?\n/gi, '$1 ').replace(/\r?\n/g, '').replace(/\\(par|line|sect|page)\b ?/g, '\n').replace(/\\\n/g, '\n').replace(/\\tab\b ?/g, '\t');
  s = s.replace(/\\'([0-9a-f]{2})/gi, (_, h: string) => new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(h, 16)])));
  s = s.replace(/\\u(-?\d+) ?\??/g, (_, n: string) => String.fromCharCode((Number(n) + 65536) % 65536));
  s = s.replace(/\\endash\b ?/g, '-').replace(/\\emdash\b ?/g, '--').replace(/\\([\\{}])/g, (_, c: string) => ({ '\\': '\u0001', '{': '\u0002', '}': '\u0003' })[c]!).replace(/\\~/g, ' ').replace(/\\[-_]/g, '-');
  s = s.replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
  return s.replace(/\u0001/g, '\\').replace(/\u0002/g, '{').replace(/\u0003/g, '}');
}

/** One file out of a zip archive. */
async function unzip(b: Uint8Array, wanted: string): Promise<Uint8Array | null> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && p + 46 <= b.length; n--) {
    const size = v.getUint32(p + 20, true);
    const [nameLength, extra, comment] = [28, 30, 32].map((o) => v.getUint16(p + o, true));
    const name = decodeText(b.subarray(p + 46, p + 46 + nameLength));
    if (name === wanted) {
      const at = v.getUint32(p + 42, true);
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const packed = b.slice(from, from + size);
      if (v.getUint16(p + 10, true) === 0) return packed;
      return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    p += 46 + nameLength + extra + comment;
  }
  return null;
}

/** Plain text of a .docx file. */
export async function wordText(b: Uint8Array): Promise<string> {
  const xml = await unzip(b, 'word/document.xml');
  if (!xml) return '';
  return new TextDecoder().decode(xml)
    .replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<w:noBreakHyphen\/>/g, '-').replace(/<w:instrText[^>]*>[^<]*<\/w:instrText>/g, '')
    .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
}
