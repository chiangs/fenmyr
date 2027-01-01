import type { LocalFigures } from '../../src/shared/localFigures.ts';

/** The app's figures as they were when the trial was made, which decide what each call sends. The trial's result changes the
 *  app's own, and the answers it kept are read against the board their model was shown, so these stay as they are. Before a
 *  new trial, take the app's again. */
export const FIGURES: LocalFigures = {
  jobs: {
    rewrite: {
      window: 4_000,
      prompt: 300,
      answer: 1_500,
      seconds: { load: 120, first: 5, done: 10 },
      temperature: 0.5,
      size: { smallest: 4, recommended: 8 },
      cleared: true,
    },
    ask: {
      window: 8_000,
      prompt: 1_200,
      answer: 2_000,
      seconds: { load: 120, first: 5, done: 30 },
      temperature: 0.2,
      size: { smallest: 8, recommended: 14 },
      cleared: false,
    },
  },
  classes: { '12gb': { most: 10, window: 8_000 }, '24gb': { most: 21, window: 16_000 } },
  charsPerToken: 3,
  slowest: 15,
  margin: 0.1,
  listSeconds: 1.5,
};
