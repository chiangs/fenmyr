import type { Chapter } from '../app/tourPlan.ts';
import { PROCESS_TOUR } from './tourSteps.ts';

/** /learn's chapters on a process prototype, in the order its list shows them. */
export const PROCESS_CHAPTERS: readonly Chapter[] = [{ word: 'look', name: 'Look around', steps: PROCESS_TOUR }];
