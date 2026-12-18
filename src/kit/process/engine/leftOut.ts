// What the engine does not yet take into account, so Simulate can say so beside its figures and a person can tell a limit
// of the model from a fact about their process. A change that teaches the engine one of these deletes its entry, and the
// line loses it; with none left there is no line.

/** One thing the model leaves out: `words` are how the line says it. */
export type LeftOut = { id: string; words: string };

export const LEFT_OUT: readonly LeftOut[] = [
  // a role with people is busy with this process's work and with nothing else, and other roles are never busy at all
  { id: 'busy', words: 'people’s other work' },
  // a step begins only on its role's days, but once begun its time runs through nights and weekends
  { id: 'hours', words: 'working hours' },
  // a step's time is the same in every run, though the cases coming in vary
  { id: 'varies', words: 'how times vary' },
];

/** "This model leaves out people’s other work, working hours and how times vary", or nothing when it leaves out nothing. */
export function leftOutLine(items: readonly LeftOut[] = LEFT_OUT): string | undefined {
  const words = items.map(i => i.words);
  const last = words.at(-1);
  if (last === undefined) return undefined;
  const list = words.length === 1 ? last : `${words.slice(0, -1).join(', ')} and ${last}`;
  return `This model leaves out ${list}.`;
}
