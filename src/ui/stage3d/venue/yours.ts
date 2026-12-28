/** The amp and pedals from the Tone screen, as they stand behind you on stage. */
import { ampInfo, cabInfo, pedalInfo } from '../../../audio/rig/catalog';
import type { Rig } from '../../../audio/rig/state';
import type { BacklineAmp } from './backline';

const KNOB = { chicken: '#1c1613', skirt: '#101011', cap: '#1a1a1a', pointer: '#17120d', chrome: '#c9ccd0' } as const;

/** Null while the rig is switched off: then the band brings an amp that suits the song. */
export function yourGear(rig: Rig): { amp: BacklineAmp; pedals: string[] } | null {
  if (!rig.on) return null;
  const info = ampInfo(rig.amp.id);
  const { look } = info;
  const cab = cabInfo(rig.cab ?? info.cab);
  const stack = look.type === 'head';
  const box = stack ? cab.look.size : look.size;
  // A cabinet for a combo's speakers has no size of its own: a head stands on one as large as itself.
  const [width, height, depth] = box[0] > 0 ? box : [look.size[0], 0.5, 0.3];
  return {
    amp: {
      id: info.id, name: info.name, kind: stack ? 'stack' : 'combo', width, height, depth, head: stack ? look.size[1] : 0,
      cover: look.covering, grille: 'weave', cloth: { pattern: look.cloth, colour: look.grille }, panel: look.panel,
      knobs: info.controls.filter((c) => !c.options).length, knob: KNOB[look.knob], piping: look.piping ?? undefined, corners: look.weave !== 'tweed', lamp: look.lamp,
    },
    pedals: rig.pedals.flatMap((p) => pedalInfo(p.id)?.look.body ?? []),
  };
}
