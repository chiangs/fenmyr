import type { Flow } from '../engine/flow.ts';
import { routeTaken } from '../engine/routeTry.ts';
import { shareChanges } from '../engine/shareTry.ts';
import { startedBy } from '../engine/sooner.ts';
import type { Try } from '../engine/tries.ts';
import { drawn } from './tryDraw.ts';
import { rulesBrought, type Trial } from './tryRun.ts';

// Putting the changes being tried on the board. The panel's "Put these on the board" sends Fenmyr each change that did
// something, with the ids of the cards and wires the parts it touches came from (as the flow was before it), so Myra can
// change those, and for a change the person said goes with its rule, the rules it goes against with their cards. A step
// started sooner and a path turned off are wires more or less, not words, so they say what to draw (`draw`, tryDraw.ts).
// Fenmyr asks her to change the board, and then to build; its check of the new flow against these is the engine's triesMade.
export type BoardTry = {
  try: Try;
  what: string;
  was: string;
  cards: string[];
  withRule: boolean;
  rules?: { text: string; cards: string[] }[];
  draw?: string;
};

type Parted = { cards: string[] };

// the parts of the flow a change touches: the one it changes, and for a skipped step the moves into it, whose way on changes.
// A step started sooner has the step it starts after, the moves into it, which go on, the moves it is started by and the
// steps it leads to, which now wait for it. A limit has the person and the cards that said what they could take on. A share has
// the step, the wires of each choice whose share changes and the cards that said it, and a shorter way the step, the wires it
// takes cases from with the cards that said how often they are taken, and the step or end it goes to.
function touched(flow: Flow, t: Try): Parted[] {
  switch (t.kind) {
    case 'number':
      return flow[t.part].filter(x => x.id === t.id);
    case 'skip':
      return [...flow.steps.filter(s => s.id === t.step), ...flow.moves.filter(m => m.to.includes(t.step))];
    case 'sooner': {
      const leadsTo = new Set(flow.moves.filter(m => m.from === t.step).flatMap(m => m.to));
      return [
        ...flow.steps.filter(s => s.id === t.step || s.id === t.after),
        ...flow.moves.filter(m => m.to.includes(t.step)),
        ...startedBy(flow, t.step, t.after),
        ...flow.steps.filter(s => leadsTo.has(s.id)),
      ];
    }
    case 'give':
    case 'work':
    case 'wait':
      return flow.steps.filter(s => s.id === t.step);
    case 'off':
      return flow.moves.filter(m => m.id === t.move);
    case 'tell':
      return flow.messages.filter(m => m.id === t.message);
    case 'grant':
      return flow.people.filter(p => p.id === t.person);
    case 'limit':
      return flow.people
        .filter(p => p.id === t.person)
        .flatMap(p => [
          p,
          ...(p.handles ? [p.handles] : []),
          ...(p.meets ? [p.meets] : []),
          ...(p.people ? [p.people] : []),
        ]);
    case 'share': {
      const changed = new Set(shareChanges(flow, t).map(c => c.choice));
      const moves = flow.moves.filter(m => m.from === t.step && m.choice !== undefined && changed.has(m.choice));
      return [...flow.steps.filter(s => s.id === t.step), ...moves, ...moves.flatMap(m => m.share ?? [])];
    }
    case 'route': {
      const taken = routeTaken(flow, t);
      return [
        ...flow.steps.filter(s => s.id === t.step),
        ...taken,
        ...taken.flatMap(m => m.share ?? []),
        ...[...flow.steps, ...flow.ends].filter(x => x.id === t.to),
      ];
    }
    default: {
      const unhandled: never = t;
      return unhandled;
    }
  }
}

/** The changes that did something, as Fenmyr is sent them: one left out ("it names no step") is not put on the board. */
export function boardTries(trial: Trial): BoardTry[] {
  const brought = rulesBrought(
    trial.before,
    trial.entries.map(e => e.tried),
    trial.changes,
  );
  return trial.entries.flatMap((e, i): BoardTry[] => {
    if (e.why !== undefined) return [];
    const t = e.tried.try,
      cards = [...new Set(touched(e.on, t).flatMap(p => p.cards))],
      draw = drawn(e.on, t),
      against = e.tried.withRule
        ? (brought.get(i) ?? []).flatMap(id => trial.before.flow.rules.filter(r => r.id === id))
        : [];
    return [
      {
        try: t,
        what: e.what,
        was: e.was,
        cards,
        withRule: e.tried.withRule,
        ...(against.length ? { rules: against.map(r => ({ text: r.text, cards: r.cards })) } : {}),
        ...(draw === '' ? {} : { draw }),
      },
    ];
  });
}

/** Tells Fenmyr, which holds the preview, to put the changes on the board. Nothing happens in a page that isn't in it. */
export function putOnBoard(trial: Trial) {
  if (parent === window) return;
  parent.postMessage({ fenmyrPreview: true, type: 'tries', tries: boardTries(trial) }, '*');
}
