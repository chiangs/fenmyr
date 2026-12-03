// The one hook for the end of onboarding, apart from setup and the tour so neither imports the other for it. Setup
// reports Skip setup and I'll explore on my own as skipped; the tour reports finished, or ended when it is left early.
export type OnboardingEnd = { tour: 'finished' | 'ended' | 'skipped' };

const waiting: ((end: OnboardingEnd) => void)[] = [];

/** Runs fn on every way out of setup or the tour, each time one happens. */
export const afterOnboarding = (fn: (end: OnboardingEnd) => void) => {
  waiting.push(fn);
};

export const onboardingOver = (end: OnboardingEnd) => {
  for (const fn of waiting) fn(end);
};
