// Runs start-up as a list of named steps, so one that throws is reported by its name and the rest still start. It
// touches no page, so a plain Node test runs it (tests/startUp.ts).

export type Step = readonly [name: string, start: () => void];

/** A step that threw, or that the list names twice. It carries the step's name in its words and the stack of what it threw. */
export class StartUpError extends Error {
  readonly step: string;
  constructor(step: string, cause: unknown) {
    super(`${step} did not start: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'StartUpError';
    this.step = step;
    // the frames that matter are where the step threw, not here
    if (cause instanceof Error && cause.stack) this.stack = cause.stack;
  }
}

/** Starts each step in order. A step that throws goes to `report` and the next one starts; a name or a function listed a
 * second time is reported and not started again, since starting twice would bind its listeners twice. */
export function runSteps(steps: readonly Step[], report: (failure: StartUpError) => void) {
  const names = new Set<string>();
  const starts = new Set<() => void>();
  for (const [name, start] of steps) {
    if (names.has(name) || starts.has(start)) {
      report(new StartUpError(name, new Error('it is listed twice')));
      continue;
    }
    names.add(name);
    starts.add(start);
    try {
      start();
    } catch (err) {
      report(new StartUpError(name, err));
    }
  }
}
