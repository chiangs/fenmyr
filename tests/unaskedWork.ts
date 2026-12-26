// What a build does to a step's work and a role's people (src/kit/process/engine/unaskedNumbers.ts), as to the other numbers
// in tests/unaskedNumbers.ts: one a card gave stays; one the build changed while its cards did not, and the request doesn't
// speak of, goes back; one no card or request gave is made up and comes off the file, in a first build too, and a work of 0
// with it, since a wait nobody said is a guess; what comes off is then a guess. A length of work the request says ("2 hours
// of work") is the person's, as a step's time is. In Node, with no app.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const c = checks();

type Raw = Record<string, unknown>;
const PILOTS: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));
const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
const CARDS: BoardBrief['cards'] = [
  note('triage-step', 'Triage the idea'),
  note('legal-people', 'Legal has 2 people'),
  note('legal-work', 'A legal review is 4 hours of work'),
  note('detail-wait', 'Adding the detail waits two days for the idea owner'),
];
const BOARD: BoardBrief = { v: 1, cards: CARDS };
const reworded = (id: string): BoardBrief => ({
  v: 1,
  cards: CARDS.map(x => (x.id === id ? { ...x, title: `${x.title}, reworded` } : x)),
});

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const clone = (): Raw => structuredClone(PILOTS);
const listOf = (flow: Raw, key: string): Raw[] => {
  const list = flow[key];
  if (!Array.isArray(list)) throw new Error(`${key} is not a list`);
  return list;
};
const change = (flow: Raw, key: string, id: string, patch: Raw): Raw => ({
  ...flow,
  [key]: listOf(flow, key).map(x => (x.id === id ? { ...x, ...patch } : x)),
});
const nameOf = (flow: Raw, key: string, id: string): Raw => {
  const found = listOf(flow, key).find(x => x.id === id);
  if (!found) throw new Error(`no ${key} ${id}`);
  return found;
};

const back = (flow: Raw, board: BoardBrief = BOARD, request = '') => {
  const r = unasked({ board: BOARD, flow: PILOTS }, { board, flow }, request);
  assert.equal(r.unread, false);
  return r;
};
const lines = (r: ReturnType<typeof back>) => r.parts.map(p => [p.part, p.id, p.kind, p.words]);

// the pilots as a build that read the work and the people from cards leaves them: Legal has 2 people in place of its limit,
// a legal review is 4 hours of its day, and adding the detail is a wait that keeps nobody busy
const legalPeople = { count: 2, cards: ['legal-people'] };
const WORKED: Raw = change(
  change(
    (() => {
      const { handles: _, ...legal } = nameOf(clone(), 'people', 'legal');
      return {
        ...clone(),
        people: listOf(clone(), 'people').map(p => (p.id === 'legal' ? { ...legal, people: legalPeople } : p)),
      };
    })(),
    'steps',
    'legal',
    { work: 4, workSaid: { cards: ['legal-work'] } },
  ),
  'steps',
  'detail',
  { work: 0, workSaid: { cards: ['detail-wait'] } },
);
const fromWorked = (flow: Raw, board: BoardBrief = BOARD, request = '') => {
  const r = unasked({ board: BOARD, flow: WORKED }, { board, flow }, request);
  assert.equal(r.unread, false);
  return r;
};
const FIRST = { v: 1, name: 'Process', people: [], steps: [], ends: [], moves: [] };
const firstBuild = (flow: Raw, request = '') =>
  unasked({ board: { v: 1, cards: [] }, flow: FIRST }, { board: BOARD, flow }, request);
const parsed = (flow: unknown) => {
  const p = parseFlow(flow);
  if (p.kind !== 'ok') throw new Error('the flow does not read');
  return p.flow;
};

await c.check('a work and a number of people a card gave stay, in a first build and after it', () => {
  assert.equal(parseFlow(WORKED).kind, 'ok');
  assert.deepEqual(fromWorked(structuredClone(WORKED)).parts, []);
  assert.deepEqual(
    lines(firstBuild(structuredClone(WORKED))).map(l => l.slice(0, 2)),
    [
      ['moves', 'triage-decline'],
      ['moves', 'assess-decline'],
    ],
    'only the fixture’s own guesses, and neither the work, the wait nor the people',
  );
});

await c.check('a work or a number of people the build changed, whose cards did not, goes back', () => {
  const more = change(structuredClone(WORKED), 'steps', 'legal', { work: 6, workSaid: { cards: ['legal-work'] } });
  const r = fromWorked(more);
  assert.deepEqual(lines(r), [['steps', 'legal', 'changed', 'how much of Review it for legal is work, 4 h']]);
  assert.deepEqual(r.flow, WORKED, 'the file is as it was');
  assert.deepEqual(fromWorked(more, reworded('legal-work')).parts, [], 'the card that said it changed');
  assert.deepEqual(fromWorked(more, BOARD, 'A legal review is 6 hours of work now').parts, [], 'the request says it');
  const wait = change(structuredClone(WORKED), 'steps', 'detail', { work: 8, workSaid: { cards: ['detail-wait'] } });
  assert.deepEqual(lines(fromWorked(wait)), [
    ['steps', 'detail', 'changed', 'how much of Add the missing detail is work, none'],
  ]);
  assert.deepEqual(fromWorked(wait).flow, WORKED, 'the wait is a wait again');
  const three = change(structuredClone(WORKED), 'people', 'legal', { people: { count: 3, cards: ['legal-people'] } });
  const p = fromWorked(three);
  assert.deepEqual(lines(p), [['people', 'legal', 'changed', 'how many people Legal has, 2 people']]);
  assert.deepEqual(p.flow, WORKED);
  assert.deepEqual(fromWorked(three, reworded('legal-people')).parts, []);
  assert.deepEqual(fromWorked(three, BOARD, 'Legal has three people now').parts, [], 'in words');
});

await c.check(
  'a work or a number of people no card or request gave is made up and comes off, and is then a guess',
  () => {
    // the build says the security review is 8 hours of work, and gives Legal's people to the idea owner too
    const invented = change(change(structuredClone(WORKED), 'steps', 'security', { work: 8 }), 'people', 'owner', {
      people: { count: 3, cards: [] },
    });
    const r = fromWorked(invented);
    assert.deepEqual(lines(r), [
      [
        'steps',
        'security',
        'made up',
        'a number no card or request gave: how much of Review its security is work, 1 day',
      ],
      ['people', 'owner', 'made up', 'a number no card or request gave: how many people Idea owner has, 3 people'],
    ]);
    assert.deepEqual(r.flow, WORKED, 'both are off the file');
    // one said to come from a card that gave none, or from a request that never said it, comes off too
    const claimed = change(structuredClone(WORKED), 'steps', 'security', {
      work: 8,
      workSaid: { cards: [], source: 'request' },
    });
    assert.deepEqual(fromWorked(claimed, BOARD, 'Build the process').flow, WORKED);
    // a first build is checked the same way, and Legal's review with no work keeps one of them busy for all of it: a guess
    const first = firstBuild(change(structuredClone(WORKED), 'steps', 'legal', { work: 3, workSaid: undefined }));
    assert.deepEqual(
      lines(first).filter(l => l[0] !== 'moves'),
      [['steps', 'legal', 'made up', 'a number no card or request gave: how much of Review it for legal is work, 3 h']],
    );
    const legal = nameOf(isRecord(first.flow) ? first.flow : {}, 'steps', 'legal');
    assert.ok(!('work' in legal) && !('workSaid' in legal), 'its work is off the file');
    const guess = assumptions(parsed(first.flow)).find(a => a.kind === 'work' && a.id === 'legal');
    assert.deepEqual(
      guess && [guess.kind, guess.guess, guess.value],
      ['work', true, 24],
      'all of its 24 hours, a guess',
    );
  },
);

await c.check('a work of 0 a card gave stays, and one nobody gave comes off', () => {
  const waits = change(structuredClone(WORKED), 'steps', 'security', { work: 0 });
  const r = fromWorked(waits);
  assert.deepEqual(lines(r), [
    ['steps', 'security', 'made up', 'a number no card or request gave: how much of Review its security is work, none'],
  ]);
  assert.deepEqual(r.flow, WORKED, 'a wait nobody said is a guess, not a fact');
  const asked = change(structuredClone(WORKED), 'steps', 'security', {
    work: 0,
    workSaid: { cards: [], source: 'request' },
  });
  assert.deepEqual(
    fromWorked(asked, BOARD, 'Review its security only waits for the vendor').parts,
    [],
    'the request says the step waits',
  );
  assert.equal(fromWorked(asked, BOARD, 'Legal waits for the vendor').parts.length, 1, 'of another step');
  assert.equal(fromWorked(asked, BOARD, 'Change Review its security').parts.length, 1, 'with no word of a wait');
});

await c.check('a length of work the request says is the person’s, as a step’s time is', () => {
  const asked = change(clone(), 'steps', 'triage', { work: 2, workSaid: { cards: [], source: 'request' } });
  assert.deepEqual(back(asked, BOARD, 'Triage is 2 hours of work').parts, []);
  assert.deepEqual(back(asked, BOARD, 'Triage takes two hours of someone’s time').parts, [], 'in words');
  assert.deepEqual(back(asked, BOARD, 'Triage is 120 minutes of work').parts, [], 'in minutes');
  const r = back(asked, BOARD, 'Triage is 3 hours of work');
  assert.deepEqual(
    lines(r).map(l => l.slice(0, 3)),
    [['steps', 'triage', 'made up']],
    'a figure the request lacks',
  );
  assert.deepEqual(r.flow, PILOTS);
  const people = change(clone(), 'people', 'owner', { people: { count: 2, cards: [], source: 'request' } });
  assert.deepEqual(back(people, BOARD, 'Assume two idea owners').parts, []);
  assert.equal(back(people, BOARD, 'Assume more idea owners').parts.length, 1);
});

await c.check('a request’s days of work are the role’s working days, and a step’s own days stay the clock’s', () => {
  const legal = (work: number, takes: number) =>
    change(clone(), 'steps', 'legal', { takes, work, workSaid: { cards: [], source: 'request' } });
  const kept = (work: number, takes: number, request: string) => back(legal(work, takes), BOARD, request).parts;
  // Legal works 09:00 to 17:00, so a day of its work is 8 hours and a week of it 40
  assert.deepEqual(kept(16, 48, 'Legal review is 2 days of work'), [], 'two working days');
  assert.deepEqual(kept(48, 48, 'Legal review is 2 days of work'), [], 'the clock’s two days, as before');
  assert.deepEqual(kept(4, 24, 'Legal review is half a day of work'), [], 'half a working day');
  assert.deepEqual(kept(40, 168, 'Legal review is a week of work'), [], 'a working week');
  assert.deepEqual(kept(12, 24, 'Legal review is 1.5 days of work'), [], 'a day and a half, in figures');
  const r = back(legal(20, 24), BOARD, 'Legal review is 2 days of work');
  assert.deepEqual(
    lines(r).map(l => l.slice(0, 3)),
    [['steps', 'legal', 'made up']],
    'a figure that is neither a role’s two days nor the clock’s',
  );
  assert.deepEqual(r.flow, PILOTS);
  // a step's time is a clock's: "takes 2 days" is 48, and its work follows the role's hours only when it is of work
  const takes = back(change(clone(), 'steps', 'legal', { takes: 16 }), BOARD, 'Legal review takes 2 days');
  assert.deepEqual(
    lines(takes).map(l => l.slice(0, 3)),
    [['steps', 'legal', 'changed']],
    'a step that takes 2 days is not 16 hours',
  );
});

c.done();
