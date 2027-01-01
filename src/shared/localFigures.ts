import type { LocalJob } from './localJobs.ts';

/** What one job asks of a local model, and what it is held to. */
type JobFigures = {
  /** The smallest context window the job is offered at, in tokens. */
  window: number;
  /** The most the fixed part of its prompt may take, and the most it may answer with, in tokens. */
  prompt: number;
  answer: number;
  /** The longest a model may take to load, to its first token once loaded, and to a finished answer of a usual length. */
  seconds: { load: number; first: number; done: number };
  temperature: number;
  /** Billions of parameters: the smallest worth using, and the size to recommend. */
  size: { smallest: number; recommended: number };
  /** Whether the trial found a local model that does it well enough to offer. */
  cleared: boolean;
};

export type LocalFigures = {
  jobs: Record<LocalJob, JobFigures>;
  /** By the graphics memory of the computers a model is for: the most it may take once loaded, in GB, and the window it is
   *  run with. */
  classes: Record<'12gb' | '24gb', { most: number; window: number }>;
  charsPerToken: number;
  /** Tokens a second on the slowest computer that is waited for, so a long answer isn't ended while it is being written. */
  slowest: number;
  /** The share of a window left free, for an estimate that comes out too low. */
  margin: number;
  /** The longest to wait for the server's list of models. */
  listSeconds: number;
};

/** Whether the figures below were measured. Until the trial of local models has run (#1227) they are stand-ins. */
export const TRIALLED = false;

/** Every figure of the trial's that the app uses, in one place, so its result changes values and no code. */
export const LOCAL_FIGURES: LocalFigures = {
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
