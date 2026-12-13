import type { Flow } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import { capital, type Done, namesOf } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { clear } from './simPaired.ts';

// What a change does to the queue, read from the runs of the process as it is now and the same runs of the change. A person's
// line is a queue when it keeps growing in nearly every run (overRuns.ts says when). A queue is gone when no line grows any more
// and the ones that did have at least halved, shorter when someone's line is clearly shorter and some line still grows, and
// moved when one person's queue is relieved while another's is made longer or begins. "Clearly" is the same more than 6 in 10
// pairs of runs that How sure uses, so a queue a change only shifts by luck is not said to have moved. Pure.

export type Effect =
  | { kind: 'gone'; from: string[] }
  | { kind: 'shorter'; from: string[] }
  | { kind: 'moved'; from: string[]; to: string[] }
  | { kind: 'worse'; to: string[] }
  | { kind: 'none' };

// how many were waiting for `person` as the last case started, in each run
const waitingAtLast = ({ results }: Done, person: string): number[] =>
  results.map(r => r.queues.find(q => q.person === person)?.waitingAtLast ?? 0);

/** What `other` does to the queues of `now`, both made of the same runs. People are named in the order a case meets them. */
export function effectOf(now: Done, other: Done): Effect {
  const order = metOrder(now.flow);
  const at = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  const people = [...new Set([...now.over.people, ...other.over.people].map(p => p.person))].toSorted(
    (a, b) => at(a) - at(b),
  );
  const [from, to, still] = [new Set<string>(), new Set<string>(), new Set<string>()];
  for (const person of people) {
    const [a, b] = [now, other].map(d => d.over.people.find(p => p.person === person));
    const [grew, grows] = [a?.growing === true, b?.growing === true];
    if (grows) still.add(person);
    const [was, is] = [waitingAtLast(now, person), waitingAtLast(other, person)];
    const runs = Math.min(was.length, is.length);
    let [longer, shorter] = [0, 0];
    for (let i = 0; i < runs; i++) {
      if ((is[i] ?? 0) > (was[i] ?? 0)) longer++;
      else if ((is[i] ?? 0) < (was[i] ?? 0)) shorter++;
    }
    if (grew && (!grows || clear(shorter, runs))) from.add(person);
    if (grows && (!grew || clear(longer, runs))) to.add(person);
  }
  const [gone, begun] = [[...from], [...to]];
  if (gone.length > 0 && begun.length > 0) return { kind: 'moved', from: gone, to: begun };
  if (begun.length > 0) return { kind: 'worse', to: begun };
  if (gone.length === 0) return { kind: 'none' };
  const halved = gone.every(p => {
    const [a, b] = [now, other].map(d => d.over.people.find(x => x.person === p)?.waitingAtLast.middle ?? 0);
    return (b ?? 0) * 2 <= (a ?? 0);
  });
  return { kind: still.size === 0 && halved ? 'gone' : 'shorter', from: gone };
}

const names = (flow: Flow, people: string[]): string => andList(people.map(p => personName(flow, p)));

/** What the change does to the queue in a line, in the flow's own words for its cases and people; none for a change that leaves
 *  the queues as they were. A change that moves a queue says where to. */
export function queueWords(effect: Effect, flow: Flow): string {
  const { many } = namesOf(flow);
  switch (effect.kind) {
    case 'gone':
      return `${capital(many)} no longer pile up in front of ${names(flow, effect.from)}.`;
    case 'shorter':
      return `The queue in front of ${names(flow, effect.from)} is shorter.`;
    case 'moved':
      return `The queue moves from ${names(flow, effect.from)} to ${names(flow, effect.to)}.`;
    case 'worse':
      return `The queue in front of ${names(flow, effect.to)} is longer.`;
    case 'none':
      return '';
    default: {
      const unhandled: never = effect;
      return unhandled;
    }
  }
}
