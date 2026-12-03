import type { SayAction } from '../myra/say.ts';

// The one hook for the end of onboarding, apart from setup and the tour so neither imports the other for it. Setup
// reports Skip setup and I'll explore on my own as skipped; the tour reports finished, or ended when it is left early.
export type OnboardingEnd = { tour: 'finished' | 'ended' | 'skipped' };

const waiting: ((end: OnboardingEnd) => void)[] = [];
const closing: (() => SayAction | null)[] = [];

/** Runs fn on every way out of setup or the tour, each time one happens. */
export const afterOnboarding = (fn: (end: OnboardingEnd) => void) => {
  waiting.push(fn);
};

/** Adds a button to Myra's line when the tour is finished, ahead of her own: fn is asked each time and says no with null. */
export const offerWhenTourEnds = (fn: () => SayAction | null) => {
  closing.push(fn);
};

export const onboardingOver = (end: OnboardingEnd) => {
  for (const fn of waiting) fn(end);
};

/** What those who offered want said when the tour is finished, read after onboardingOver so what it made is there. */
export const tourEndOffers = () => closing.flatMap(fn => fn() ?? []);
