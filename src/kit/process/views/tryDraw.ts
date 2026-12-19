import type { Flow, Move } from '../engine/flow.ts';
import { percent } from '../engine/numberWords.ts';
import { routeFlow } from '../engine/routeTry.ts';
import { sharesAt } from '../engine/shares.ts';
import { shareChanges } from '../engine/shareTry.ts';
import { soonerFlow, startedBy } from '../engine/sooner.ts';
import type { Try } from '../engine/tries.ts';
import { stepName, targetName } from '../engine/words.ts';
import { andList } from './roleWords.ts';

// What Myra is told to draw when the changes tried are put on the board, for the ones that are a wire more or less and not
// words on a card: a step started sooner, a path turned off and a shorter way. How often a choice is made is said on its wire
// as the build reads it back, "Sent back, 15%", for each choice whose number the change sets. Each part is named as the process names it with
// the id of its card, so she can find it, and the wires are what the board has before the change. Pure, so Node can read it.

const cardOf = (flow: Flow, id: string): string | undefined =>
  (flow.steps.find(s => s.id === id) ?? flow.ends.find(e => e.id === id))?.cards[0];

const named = (flow: Flow, id: string): string => {
  const card = cardOf(flow, id);
  return card === undefined ? targetName(flow, id) : `${targetName(flow, id)} (card ${card})`;
};

// the words and the dash a wire has, which the wire that stands in for it keeps
const likeIt = (m: Move): string => {
  const words = m.label ?? m.choice;
  return `${words === undefined ? '' : ` with the words “${words}”`}${m.optional ? ' as a dashed wire' : ''}`;
};

const wire = (flow: Flow, from: string, to: string, m: Move): string =>
  `a Flow wire from ${named(flow, from)} to ${named(flow, to)}${likeIt(m)}`;

// The step has a wire from the step it starts after, the wire that led into it goes on to what it leads to, and what it
// leads to waits for both. Nothing when the engine can't do it.
function sooner(flow: Flow, step: string, after: string): string[] {
  const way = flow.moves.find(m => m.from === step);
  const made = soonerFlow(flow, step, after);
  if (!way || typeof made === 'string' || made === flow) return [];
  const starts = startedBy(flow, step, after);
  const into = flow.moves.filter(m => m.to.includes(step) && !starts.includes(m));
  const parts = starts.filter(m => !m.to.includes(step)).map(m => wire(flow, after, step, m));
  for (const m of into) {
    const instead = way.to.filter(to => !m.to.includes(to)).map(to => wire(flow, m.from, to, m));
    const off = `take off the wire from ${named(flow, m.from)} to ${named(flow, step)}`;
    parts.push(instead.length > 0 ? `${off} and draw ${andList(instead)} in its place` : off);
  }
  const holds = way.to.filter(to => flow.steps.some(s => s.id === to));
  const waits = [...new Set([step, ...into.map(m => m.from)])].map(id => stepName(flow, id));
  if (holds.length > 0) {
    const names = andList(holds.map(to => stepName(flow, to)));
    parts.push(`${names} then ${holds.length > 1 ? 'wait' : 'waits'} for ${andList(waits)}`);
  }
  return parts;
}

// The wire is gone, and the card it led to only when nothing else reaches it, which removing waits for the person's yes.
function off(flow: Flow, id: string): string[] {
  const m = flow.moves.find(x => x.id === id);
  if (!m) return [];
  const first = flow.steps[0]?.id;
  const alone = m.to.filter(to => to !== first && !flow.moves.some(o => o !== m && o.to.includes(to)));
  const gone = m.to.map(to => `take off the wire from ${named(flow, m.from)} to ${named(flow, to)}`);
  if (alone.length === 0) return gone;
  const cards = andList(alone.map(to => named(flow, to)));
  const which = alone.length > 1 ? 'those cards' : 'that card';
  return [...gone, `nothing else reaches ${cards}, so take ${which} off too (removing a card waits for their yes)`];
}

// the words a wire has for a choice that is made so often: "Sent back, 15%", which a build reads back as the choice and its share
const shareWords = (choice: string, of: number): string => `“${choice}, ${percent(of)}”`;

// The choices whose share the change sets, each as its wire says it, on the wires from the step or in the card that says how
// often. A choice that takes what is left has no number to say.
function share(flow: Flow, t: Extract<Try, { kind: 'share' }>): string {
  const words = shareChanges(flow, t)
    .filter(c => c.said)
    .map(c => shareWords(c.choice, c.now));
  if (words.length === 0) return '';
  return `Say how often on the wires from ${named(flow, t.step)}: ${andList(words)}, or in the card that says how often.`;
}

// A wire from the step to where the shorter way goes, with its choice and how often it is taken, and the wire it takes cases
// from says how often it is taken now. A way on that had no words is one of two now and takes the name of where it goes.
function route(flow: Flow, t: Extract<Try, { kind: 'route' }>): string[] {
  const made = routeFlow(flow, t);
  if (typeof made === 'string') return [];
  const shares = sharesAt(made, t.step);
  const going = shares.find(s => s.choice === t.words.trim());
  const left = t.choice === undefined ? undefined : shares.find(s => s.choice === t.choice);
  const parts = [
    `a Flow wire from ${named(flow, t.step)} to ${named(flow, t.to)} with the words ${shareWords(t.words.trim(), going?.share ?? t.of)}`,
  ];
  if (left) parts.push(`the wire for “${t.choice}” now says ${shareWords(left.choice, left.share)}`);
  const way = t.choice === undefined ? flow.moves.find(m => m.from === t.step) : undefined;
  if (way) {
    const [to] = way.to;
    const words = way.to.map(x => targetName(flow, x)).join(' and ');
    const wired = to === undefined ? named(flow, t.step) : `${named(flow, t.step)} to ${named(flow, to)}`;
    parts.push(`the wire from ${wired} gets the words “${words}”, since ${stepName(flow, t.step)} has two ways on now`);
  }
  return parts;
}

/** What to draw on the board for `t`, made to `flow` as the board has it: empty for a change that is not a wire more or less,
 *  and for a share what to say on the wires. */
export function drawn(flow: Flow, t: Try): string {
  switch (t.kind) {
    case 'sooner':
    case 'off': {
      const parts = t.kind === 'sooner' ? sooner(flow, t.step, t.after) : off(flow, t.move);
      return parts.length > 0 ? `Draw it: ${parts.join('; ')}.` : '';
    }
    case 'share':
      return share(flow, t);
    case 'route': {
      const parts = route(flow, t);
      return parts.length > 0 ? `Draw it: ${parts.join('; ')}.` : '';
    }
    case 'number':
    case 'skip':
    case 'give':
    case 'tell':
    case 'grant':
    case 'work':
    case 'wait':
    case 'limit':
      return '';
    default: {
      const unhandled: never = t;
      return unhandled;
    }
  }
}
