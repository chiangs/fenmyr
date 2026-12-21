// The controls of a process prototype's own that no src/tweaks.json need list, which the frame sets by their key
// (src/kit/process/engine/tweaks.ts): one moved there becomes a control of its own, kept with the rest, so a prototype made
// before the view has them too. Each is named plainly, from its key and, where it names a part, the part's id as a person
// would say it.

const FIXED: Record<string, string> = {
  'flow.target.hours': 'Target, in hours',
  'flow.actual.from': 'What people say it takes, from, in hours',
  'flow.actual.to': 'What people say it takes, to, in hours',
  'flow.volume.perWeek': 'How many come in a week',
  'flow.volume.weeks': 'How many weeks they come in',
  'flow.office.from': 'Office day starts, hour of the day',
  'flow.office.to': 'Office day ends, hour of the day',
};

// an id as words: lane-hr is "hr", triage-detail is "triage detail"
const words = (id: string): string =>
  id
    .replace(/^lane[-_]/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const PEOPLE: Record<string, string> = {
  'handles.cases': 'cases handled',
  'handles.per': 'handled a day or a week',
  'meets.everyWeeks': 'weeks between meetings',
  'meets.upTo': 'cases taken at a meeting',
  'people.count': 'how many people',
  'hours.from': 'starts work, hour of the day',
  'hours.to': 'stops work, hour of the day',
};

const STEPS: Record<string, string> = {
  takes: 'hours it takes',
  work: 'how much of it is work',
  'takesRange.from': 'quickest of 8 in 10 visits, in hours',
  'takesRange.to': 'slowest of 8 in 10 visits, in hours',
};

/** The name of a control the process kit may set that tweaks.json doesn't list, or nothing when `key` is not one. */
export function ownKnobLabel(key: string): string | undefined {
  const fixed = Object.hasOwn(FIXED, key) ? FIXED[key] : undefined;
  if (fixed !== undefined) return fixed;
  const [flow, part, id, ...rest] = key.split('.');
  if (flow !== 'flow' || !id || !/^[\w-]+$/.test(id)) return undefined;
  if (part === 'moves' && rest.join('.') === 'share') return `How often ${words(id)} is chosen`;
  const table = part === 'people' ? PEOPLE : part === 'steps' ? STEPS : undefined;
  const field = rest.join('.');
  const named = table && Object.hasOwn(table, field) ? table[field] : undefined;
  return named === undefined ? undefined : `${capital(words(id))}: ${named}`;
}
