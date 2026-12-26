import type { Flow } from './flow.ts';

// What the engine does not yet take into account, so Simulate can say so beside its figures and a person can tell a limit
// of the model from a fact about their process. A change that teaches the engine one of these deletes its entry, and the
// line loses it; with none left there is no line.

/** One thing the model leaves out: `words` are how the line says it, and `when` which flows it is left out of, all when none. */
export type LeftOut = { id: string; words: string; when?: (flow: Flow) => boolean };

// someone who is not a system, has no limit and does a step that takes time: they begin every case they get as their day
// begins, however many come
const unlimited = (flow: Flow): boolean =>
  flow.people.some(
    p => !p.system && !p.handles && !p.meets && !p.people && flow.steps.some(s => s.by === p.id && s.takes > 0),
  );

export const LEFT_OUT: readonly LeftOut[] = [
  // a role with a limit is busy with this process's work and with nothing else
  { id: 'busy', words: 'people’s other work' },
  // every line is first come, first served
  { id: 'priorities', words: 'priorities' },
  // a case runs on until it ends or is cut off
  { id: 'withdrawn', words: 'cases withdrawn before they end' },
  // a role's people are there every working day
  { id: 'absence', words: 'time off' },
  // each field, choice and step time is drawn on its own
  { id: 'together', words: 'how a case’s details depend on each other' },
  { id: 'nolimit', words: 'how busy anyone with no limit is', when: unlimited },
];

/** What is left out of the runs of `flows`: each item, and one with `when` when any of them has what it is about. */
export const leftOutOf = (flows: readonly Flow[]): LeftOut[] =>
  LEFT_OUT.filter(i => i.when === undefined || flows.some(i.when));

/** "This model leaves out people’s other work, … and …", or nothing when it leaves out nothing. */
export function leftOutLine(items: readonly LeftOut[]): string | undefined {
  const words = items.map(i => i.words);
  const last = words.at(-1);
  if (last === undefined) return undefined;
  const list = words.length === 1 ? last : `${words.slice(0, -1).join(', ')} and ${last}`;
  return `This model leaves out ${list}.`;
}
