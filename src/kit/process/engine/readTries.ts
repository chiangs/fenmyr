import type { Limit } from './limitTry.ts';
import type { Try } from './tries.ts';

// A list of tries from outside the kit, such as the list Fenmyr is sent to check a build against, read where it enters: each
// as the panel makes it, and nothing a try does not have. Pure.

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

// the fields of each part a number can be, as tweaks.ts has them
const NUMBERS: Record<string, readonly string[]> = {
  moves: ['value'],
  reminders: ['after', 'every'],
  steps: ['takes'],
};

function readNumber(x: Raw): Try | null {
  const { part, id, field, value } = x;
  if (!isText(id) || typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (part !== 'moves' && part !== 'reminders' && part !== 'steps') return null;
  if (field !== 'value' && field !== 'after' && field !== 'every' && field !== 'takes') return null;
  return NUMBERS[part]?.includes(field) ? { kind: 'number', part, id, field, value } : null;
}

function readLimit(x: unknown): Limit | null {
  if (!isRecord(x)) return null;
  if (x.kind === 'none') return { kind: 'none' };
  if (x.kind === 'people') return isNumber(x.count) ? { kind: 'people', count: x.count } : null;
  if (x.kind === 'handles')
    return isNumber(x.cases) && (x.per === 'day' || x.per === 'week')
      ? { kind: 'handles', cases: x.cases, per: x.per }
      : null;
  return x.kind === 'meets' && isNumber(x.everyWeeks) && isNumber(x.upTo)
    ? { kind: 'meets', everyWeeks: x.everyWeeks, upTo: x.upTo }
    : null;
}

function readTry(x: unknown): Try | null {
  if (!isRecord(x)) return null;
  switch (x.kind) {
    case 'number':
      return readNumber(x);
    case 'skip':
      if (!isText(x.step) || (x.as !== undefined && !isText(x.as))) return null;
      return { kind: 'skip', step: x.step, ...(x.as === undefined ? {} : { as: x.as }) };
    case 'sooner':
      return isText(x.step) && isText(x.after) ? { kind: 'sooner', step: x.step, after: x.after } : null;
    case 'give':
      return isText(x.step) && isText(x.person) ? { kind: 'give', step: x.step, person: x.person } : null;
    case 'off':
      return isText(x.move) ? { kind: 'off', move: x.move } : null;
    case 'tell':
      return isText(x.message) && isText(x.person) ? { kind: 'tell', message: x.message, person: x.person } : null;
    case 'grant':
      return isText(x.person) && isText(x.authority)
        ? { kind: 'grant', person: x.person, authority: x.authority }
        : null;
    case 'work':
    case 'wait':
      return isText(x.step) && isNumber(x.hours) ? { kind: x.kind, step: x.step, hours: x.hours } : null;
    case 'limit': {
      const limit = readLimit(x.limit);
      return isText(x.person) && limit ? { kind: 'limit', person: x.person, limit } : null;
    }
    case 'share':
      return isText(x.step) && isText(x.choice) && isNumber(x.of)
        ? { kind: 'share', step: x.step, choice: x.choice, of: x.of }
        : null;
    case 'route':
      if (!isText(x.step) || !isText(x.to) || !isText(x.words) || !isNumber(x.of)) return null;
      if (x.choice !== undefined && !isText(x.choice)) return null;
      return {
        kind: 'route',
        step: x.step,
        ...(x.choice === undefined ? {} : { choice: x.choice }),
        to: x.to,
        words: x.words,
        of: x.of,
      };
    default:
      return null;
  }
}

/** A list of tries from outside the kit, such as the list Fenmyr is sent to check a build against: each as the panel makes
 *  it, a number only of a part's field a control can set. Null when it is not a list or any entry is not a try. */
export function readTries(x: unknown): Try[] | null {
  if (!Array.isArray(x)) return null;
  const tries = x.map(readTry);
  return tries.every(t => t !== null) ? tries : null;
}
