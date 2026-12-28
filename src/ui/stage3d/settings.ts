/** What the player chose for the stage. Kept with the other settings; no 3D code in here, so the start page stays light. */
import type { GuitarChoice } from './guitars/models';

export interface StageSettings {
  on: boolean;
  /** One quiet camera instead of cuts. */
  still: boolean;
  /** Who you are on stage. */
  you: string;
  guitar: GuitarChoice;
}

export const STAGE_DEFAULTS: StageSettings = { on: true, still: false, you: 'kai', guitar: { model: 'regent', paint: 'cherryburst', hardware: 'nickel', guard: 'cream' } };
