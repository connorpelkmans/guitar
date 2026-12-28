import type { Chart } from '../src/engine/chart';
import { fingerstyle } from './fingerstyle';
import { foundations } from './foundations';
import { riffs } from './riffs';

export const pieces: Chart[] = [...foundations, ...fingerstyle, ...riffs];
