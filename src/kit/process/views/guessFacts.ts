import type { Assumption } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { fieldLabel, personName, stepName } from '../engine/words.ts';
import { inFenmyr } from './gapFacts.ts';
import type { Effect } from './guessMoves.ts';
import { arriveHoursText } from './simAssume.ts';
import { namesOf } from './simDone.ts';

// What Simulate's Put the guesses on the board sends Fenmyr: each guess the runs rest on as facts, not words (what it is of, who
// to ask where a step or a person names one, and the number Simulate guesses), the ones that could change the result first, so
// that what goes on the board as questions is Fenmyr's own wording. Fenmyr reads them where they enter (src/shared/guessAsk.ts),
// which holds the same limit. Pure, so Node can read them without drawing anything.
/** How many guesses go on the board at most, which are also the most that are tried on all the runs (guessRuns.ts). */
export const MOST_GUESSES = 12;

type Guess =
  | { kind: 'volume'; perWeek: number; weeks: number }
  | { kind: 'busy'; fromWeek: number; toWeek: number; perWeek: number }
  | { kind: 'inProgress'; count: number }
  | { kind: 'arrive'; at: 'office' | 'always'; who?: string; hours?: string }
  | { kind: 'takes'; step: string; who?: string; hours: number }
  | { kind: 'spread'; step: string; who?: string; from: number; to: number }
  | { kind: 'work'; step: string; who?: string; hours: number; takes: number }
  | { kind: 'share'; step: string; who?: string; choice: string; share: number }
  | { kind: 'handles'; who: string; cases: number; per: 'day' | 'week' }
  | { kind: 'meets'; who: string; everyWeeks: number; upTo: number }
  | { kind: 'people'; who: string; count: number }
  | { kind: 'nolimit'; who: string; steps: string[] }
  | { kind: 'hours'; who: string[]; from: number; to: number }
  | { kind: 'field'; label: string };

export type GuessFacts = { process: string; one: string; many: string; guesses: Guess[]; more: number };

// the person to ask about a step: whoever does it, unless that is a system or nobody
function whoDoes(flow: Flow, step: string): string | undefined {
  const person = flow.people.find(p => p.id === flow.steps.find(s => s.id === step)?.by);
  return person && !person.system && person.name.trim() !== '' ? person.name : undefined;
}

function factOf(flow: Flow, a: Assumption): Guess {
  switch (a.kind) {
    case 'volume':
      return { kind: 'volume', perWeek: a.value.perWeek, weeks: a.value.weeks };
    case 'busy': {
      const { fromWeek, toWeek, perWeek } = a.value;
      return { kind: 'busy', fromWeek, toWeek, perWeek };
    }
    case 'inProgress':
      return { kind: 'inProgress', count: a.value.count };
    case 'arrive': {
      // cases that follow a person's hours say whose and which, in the words What this assumes uses, so the question names them
      if (a.who === undefined || a.value === 'always') return { kind: 'arrive', at: a.value };
      return { kind: 'arrive', at: a.value, who: personName(flow, a.who), hours: arriveHoursText(flow) };
    }
    case 'takes': {
      const who = whoDoes(flow, a.id);
      return { kind: 'takes', step: stepName(flow, a.id), ...(who ? { who } : {}), hours: a.value };
    }
    case 'spread': {
      const who = whoDoes(flow, a.id);
      const [from, to] = [a.value.from, a.value.to].map(h => Math.round(h * 1000) / 1000);
      return { kind: 'spread', step: stepName(flow, a.id), ...(who ? { who } : {}), from: from ?? 0, to: to ?? 0 };
    }
    case 'work': {
      const who = whoDoes(flow, a.id);
      const takes = flow.steps.find(s => s.id === a.id)?.takes ?? a.value;
      return { kind: 'work', step: stepName(flow, a.id), ...(who ? { who } : {}), hours: a.value, takes };
    }
    case 'choice': {
      const who = whoDoes(flow, a.id);
      return { kind: 'share', step: stepName(flow, a.id), ...(who ? { who } : {}), choice: a.choice, share: a.value };
    }
    case 'handles':
      return { kind: 'handles', who: personName(flow, a.id), cases: a.value.cases, per: a.value.per };
    case 'meets':
      return { kind: 'meets', who: personName(flow, a.id), everyWeeks: a.value.everyWeeks, upTo: a.value.upTo };
    case 'people':
      return { kind: 'people', who: personName(flow, a.id), count: a.value.count };
    case 'field':
      return { kind: 'field', label: fieldLabel(flow, a.id) };
    case 'nolimit':
      return { kind: 'nolimit', who: personName(flow, a.id), steps: a.steps.map(s => stepName(flow, s)) };
    case 'hours':
      // the first 12, as many names as Fenmyr reads in one question
      return {
        kind: 'hours',
        who: a.people.slice(0, 12).map(p => personName(flow, p)),
        from: a.value.from,
        to: a.value.to,
      };
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** The guesses in `ordered`, which is the order of how far each moves the result, as facts; the 12 that move it most when there
 *  are more, with how many were left out. None when there is no guess. */
export function guessFacts(flow: Flow, ordered: readonly Effect[]): GuessFacts | null {
  const all = ordered.map(e => factOf(flow, e.guess));
  const { one, many } = namesOf(flow);
  return all.length === 0
    ? null
    : {
        process: flow.name,
        one,
        many,
        guesses: all.slice(0, MOST_GUESSES),
        more: Math.max(0, all.length - MOST_GUESSES),
      };
}

/** Asks Fenmyr, which holds the preview, to put these guesses on the board as questions. Nothing happens in a page that isn't
 *  in it. */
export function askAbout(facts: GuessFacts) {
  if (!inFenmyr()) return;
  parent.postMessage({ fenmyrPreview: true, type: 'guesses', guesses: facts }, '*');
}
