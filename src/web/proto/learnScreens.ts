import type { Chapter } from '../app/tourPlan.ts';
import { PROTO_TOUR } from './tourSteps.ts';

/** /learn's chapters on a screens prototype, in the order its list shows them. */
export const SCREENS_CHAPTERS: readonly Chapter[] = [{ word: 'look', name: 'Look around', steps: PROTO_TOUR }];
