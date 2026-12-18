import type { Case, Hours, Step } from './flow.ts';
import { draw, type Luck } from './luck.ts';

// How long one visit to a step takes in a simulation of many cases, as flow.ts says: each visit draws its own time from a
// lognormal distribution whose median is the step's `takes`. Task and service times are right-skewed and never below 0, and
// the lognormal is the shape they are found to fit (Trietsch et al. 2012 for project activities, Brown et al. 2005 for
// service times), set by two numbers people can say: the typical time and how far it varies. A step's `takesRange` says the
// second, from the 10th to the 90th of its visits, the quickest and the slowest 8 in 10 visits take, which are read as
// percentiles and not as a least and a most because ranges people give hold far fewer cases than they mean them to (Soll and
// Klayman 2004). A step with a single figure is given a coefficient of variation of 0.5, low in the classes of Hopp and
// Spearman (below 0.75) and half an exponential's, which is a guess. A visit's work keeps its share of the time, so a pure
// wait stays 0. Pure: the same case, step and visit always take the same time.

/** How many standard deviations of a normal distribution the 90th percentile lies above the middle. */
export const Z90 = 1.2815515655446004;
// the spread a step with a single figure is given: a coefficient of variation of 0.5, as the log-scale σ that has it
export const DEFAULT_SIGMA = Math.sqrt(Math.log(1 + 0.5 ** 2));
// a visit is never quicker or slower than 1 visit in 1000 would be, so one long tail can't hold a role up for years
const EDGE = 0.001;

const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

/** The σ, on a log scale, of the time of a step: from the ratio of its range's ends, or the default for a single figure, and
 *  0 for a step that takes no time. */
export function sigmaOf(step: Step): number {
  if (step.takes <= 0) return 0;
  const r = step.takesRange;
  return r ? Math.log(r.to / r.from) / (2 * Z90) : DEFAULT_SIGMA;
}

/** How much slower the slowest of 8 in 10 visits is than the quickest, for a log-scale σ, and the σ that gives such a ratio. */
export const ratioOf = (sigma: number): number => Math.exp(2 * Z90 * sigma);
export const sigmaFor = (ratio: number): number => Math.log(ratio) / (2 * Z90);

/** The times 8 in 10 visits to a step that takes `takes` fall between, with this σ: its 10th and 90th percentiles. */
export const rangeAt = (takes: Hours, sigma: number): { from: Hours; to: Hours } => ({
  from: takes * Math.exp(-Z90 * sigma),
  to: takes * Math.exp(Z90 * sigma),
});

// Acklam's rational approximation of the inverse of the standard normal distribution, good to about 1e-9
const A = [
  -39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924,
];
const B = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
const C = [
  -0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878,
];
const D = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
const poly = (k: readonly number[], x: number): number => k.reduce((sum, c) => sum * x + c, 0);

/** The value a standard normal distribution is below with probability `p`, for `p` above 0 and below 1. */
export function normalAt(p: number): number {
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    return poly(C, q) / (poly(D, q) * q + 1);
  }
  if (p > 1 - 0.02425) return -normalAt(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (poly(A, r) * q) / (poly(B, r) * r + 1);
}

/** The time of a visit with luck `u`, from 0 up to 1, to a step whose median is `takes` and whose σ is `sigma`. */
export const timeAt = (takes: Hours, sigma: number, u: number): Hours =>
  takes * Math.exp(sigma * normalAt(Math.min(1 - EDGE, Math.max(EDGE, u))));

/** The step as visit number `visit` of a case finds it: its `takes` drawn by the case's luck and its `work` in proportion. The
 *  step as it is when the case has no luck (one run alone, or made by hand), gives its own time for the step, or the step
 *  takes no time. */
export function visited(step: Step, kase: Case, visit: number, luck: Luck | undefined): Step {
  const sigma = sigmaOf(step);
  if (luck === undefined || sigma === 0 || kase.takes[step.id] !== undefined) return step;
  const takes = tick(timeAt(step.takes, sigma, draw(luck.run, luck.n, `takes:${step.id}:${visit}`)));
  const work = step.work === undefined ? {} : { work: Math.min(takes, tick((step.work * takes) / step.takes)) };
  return { ...step, takes, ...work };
}
