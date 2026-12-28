/** Vinyl, tweed, speaker cloth and metal, drawn on the spot as small repeating pictures. */
import type { AmpLook, PedalLook } from '../../audio/rig/catalog';

const channel = (hex: string, i: number): number => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
/** Towards white (up to 1) or black (down to -1). */
export function shade(hex: string, by: number): string {
  const to = by > 0 ? 255 : 0;
  return `#${[0, 1, 2].map((i) => Math.round(channel(hex, i) + (to - channel(hex, i)) * Math.abs(by)).toString(16).padStart(2, '0')).join('')}`;
}
export const isLight = (hex: string): boolean => channel(hex, 0) * 0.3 + channel(hex, 1) * 0.59 + channel(hex, 2) * 0.11 > 140;

const made = new Map<string, string>();
const tile = (w: number, h: number, body: string): string => {
  const key = `${w}|${h}|${body}`;
  let url = made.get(key);
  if (!url) made.set(key, (url = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`)}")`));
  return url;
};

/** Light falling on a rough surface. */
const relief = (color: string, frequency: string, depth: number, size = 140): string =>
  tile(size, size, `<filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='2' seed='4' stitchTiles='stitch'/><feDiffuseLighting lighting-color='${color}' surfaceScale='${depth}' diffuseConstant='1.15'><feDistantLight azimuth='235' elevation='58'/></feDiffuseLighting></filter><rect width='${size}' height='${size}' filter='url(#f)'/>`);

export function covering(look: AmpLook): string {
  const c = look.covering;
  switch (look.weave) {
    case 'tweed':
      return tile(8, 8, `<rect width='8' height='8' fill='${c}'/><path d='M-2 6 6-2M0 10 10 0M2 12 12 2' stroke='${shade(c, 0.28)}' stroke-width='1.5'/><path d='M-1 3 3-1M3 11 11 3' stroke='${shade(c, -0.45)}' stroke-width='1.1'/>`);
    case 'smooth': return relief(shade(c, 0.04), '0.5', 0.35);
    default: return relief(shade(c, 0.03), '0.42', 1.7);
  }
}

export function cloth(look: AmpLook): string {
  const c = look.grille;
  const hi = shade(c, 0.22);
  const lo = shade(c, -0.38);
  switch (look.cloth) {
    case 'stripe':
      return tile(18, 6, `<rect width='18' height='6' fill='${c}'/><path d='M0 1.5h18M0 4.5h18' stroke='${lo}' stroke-width='1'/><path d='M4 0v6M13 0v6' stroke='${hi}' stroke-width='1.6' opacity='.7'/>`);
    case 'check':
      return tile(12, 12, `<rect width='12' height='12' fill='${c}'/><path d='M0 0h6v6H0zM6 6h6v6H6z' fill='${hi}' opacity='.55'/><path d='M0 3h12M0 9h12M3 0v12M9 0v12' stroke='${lo}' stroke-width='.7'/>`);
    case 'diamond':
      return tile(26, 26, `<rect width='26' height='26' fill='${c}'/><path d='M13 0 26 13 13 26 0 13z' fill='none' stroke='${shade(c, 0.42)}' stroke-width='1.6'/><path d='M13 6 20 13 13 20 6 13z' fill='${lo}' opacity='.65'/><path d='M0 0h26M0 26h26' stroke='${lo}' stroke-width='.5'/>`);
    case 'basket':
      return tile(8, 8, `<rect width='8' height='8' fill='${c}'/><path d='M0 1h4M0 3h4M4 5h4M4 7h4' stroke='${hi}' stroke-width='1.2'/><path d='M5 0v4M7 0v4M1 4v4M3 4v4' stroke='${lo}' stroke-width='1.2'/>`);
    default:
      return tile(4, 4, `<rect width='4' height='4' fill='${c}'/><path d='M0 0h2v2H0zM2 2h2v2H2z' fill='${hi}' opacity='.35'/><path d='M0 4 4 0' stroke='${lo}' stroke-width='.8'/>`);
  }
}

/** Brushed or painted metal. */
export function panel(color: string): string {
  const light = tile(300, 40, `<filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.006 0.9' numOctaves='2' seed='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 .3 0 0 0 -.07'/></filter><rect width='300' height='40' filter='url(#f)'/>`);
  return `${light}, linear-gradient(${shade(color, 0.2)}, ${color} 30%, ${shade(color, -0.14)})`;
}

export function finish(look: PedalLook): string {
  const c = look.body;
  const lit = `linear-gradient(105deg, ${shade(c, 0.24)}, ${c} 26%, ${shade(c, -0.1)} 72%, ${shade(c, -0.3)})`;
  switch (look.finish) {
    case 'hammer': return `${relief(shade(c, -0.04), '0.075', 2.4, 160)}`;
    case 'sparkle':
      return `${tile(120, 120, `<filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='1' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 .92 0 9 0 0 -5.9'/></filter><rect width='120' height='120' filter='url(#f)' opacity='.42'/>`)}, ${lit}`;
    case 'matte': return `${tile(120, 120, `<filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .5 0 0 0 -.12'/></filter><rect width='120' height='120' filter='url(#f)'/>`)}, ${lit}`;
    default: return `linear-gradient(118deg, rgb(255 255 255 / 0) 20%, rgb(255 255 255 / 0.2) 24%, rgb(255 255 255 / 0) 40%), ${lit}`;
  }
}
