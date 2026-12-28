import type { Chart } from '../src/engine/chart';
import { fingerstyle } from './fingerstyle';
import { foundations } from './foundations';
import { known } from './known';
import { riffs } from './riffs';

export const pieces: Chart[] = [...foundations, ...fingerstyle, ...riffs, ...known];
