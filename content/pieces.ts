import type { Chart } from '../src/engine/chart';
import { fingerstyle } from './fingerstyle';
import { foundations } from './foundations';
import { hits } from './hits';
import { known } from './known';
import { pop } from './pop';
import { riffs } from './riffs';

export const pieces: Chart[] = [...foundations, ...fingerstyle, ...riffs, ...known, ...hits, ...pop];
