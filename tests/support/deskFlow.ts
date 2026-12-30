import type { Flow } from '../../src/kit/process/engine/flow.ts';
import { readFlow } from './readFlow.ts';
import type { Raw } from './simFlow.ts';

/** A desk of one in an office day with `hours` of work a case, 8 unless said, `perWeek` coming in for 26 weeks and `going` said by
 *  a card to be in progress, after two weeks of waiting for a supplier with `wait`, and another number a week in the weeks of
 *  `busy`. */
export function desk(o: { perWeek: number; hours?: number; going?: number; wait?: boolean; busy?: Raw }): Flow {
  const { perWeek, hours = 8, going, wait = false, busy } = o;
  const step = (id: string, name: string, by: string, takes: number, work: number): Raw => ({
    id,
    name,
    by,
    takes,
    takesSaid: { cards: ['t'] },
    work,
    workSaid: { cards: ['w'] },
    days: [],
  });
  const inProgress = going === undefined ? {} : { inProgress: { count: going, cards: ['ip'] } };
  return readFlow({
    v: 1,
    name: 'Desk',
    volume: {
      perWeek,
      weeks: 26,
      one: 'case',
      many: 'cases',
      cards: ['vol'],
      ...inProgress,
      ...(busy ? { busy: [{ ...busy, cards: ['b'] }] } : {}),
    },
    people: [
      { id: 'sup', name: 'Supplier', system: true },
      { id: 'desk', name: 'Desk', people: { count: 1, cards: ['p'] }, hours: { from: 9, to: 17, cards: ['h'] } },
    ],
    fields: [],
    steps: [...(wait ? [step('wait', 'Wait', 'sup', 336, 0)] : []), step('do', 'Do', 'desk', hours, hours)],
    moves: [...(wait ? [{ id: 'm0', from: 'wait', to: 'do' }] : []), { id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
}
