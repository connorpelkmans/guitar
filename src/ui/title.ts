/** Title case for headings, buttons and labels. Running text stays in sentence case. */
const SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'as', 'at', 'by', 'in', 'of', 'on', 'per', 'to', 'via', 'vs']);
/** Written small on purpose: units and fingers. */
const KEEP = new Set(['ms', 'p-i-m-a', 'e', 'x']);

const cap = (w: string): string => w.replace(/^([^\p{L}\d]*)(\p{Ll})/u, (_, before: string, l: string) => before + l.toUpperCase());

/**
 * `edge` says whether this text starts or ends its line; small words are capitalised there.
 * Words that already carry a capital (MusicXML, dB, Em) are never touched.
 */
export function titleCase(text: string, edge: { first?: boolean; last?: boolean } = {}): string {
  const { first = true, last = true } = edge;
  const parts = text.split(/(\s+)/);
  const words = parts.map((p, i) => (/[\p{L}\d]/u.test(p) ? i : -1)).filter((i) => i >= 0);
  let fresh = first;
  return parts
    .map((p, i) => {
      if (!/[\p{L}]/u.test(p)) {
        // A dash or colon standing alone starts a new phrase; numbers don't.
        if (p.trim()) fresh = /[:·–]$/.test(p);
        return p;
      }
      const bare = p.toLowerCase().replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
      const start = fresh || (last && i === words[words.length - 1]);
      fresh = /[.:!?·…]["”’)]*$/.test(p);
      if (KEEP.has(bare) || /\p{Lu}/u.test(p.slice(1).replace(/-\p{Lu}/gu, ''))) return p;
      if (SMALL.has(bare) && !start) return p.replace(/\p{Lu}/u, (l) => l.toLowerCase());
      return p.split('-').map((w, k) => (k > 0 && SMALL.has(w.toLowerCase()) ? w : cap(w))).join('-');
    })
    .join('');
}

/** A sentence shown as a headline: title case, without the closing full stop. */
export const headline = (text: string): string => titleCase(text.replace(/(?<!\.)\.$/, ''));
