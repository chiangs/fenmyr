// A limit, how often a choice is made and a shorter way, put on the board, with no app. What the panel sends Myra says which
// cards each came from, the words a later build reads back as numbers ("Sent back, 15%" on the wire; "Legal handles 6 a week" is
// the change's own words) and, for a shorter way, the wire to draw with its words and the share of the wire it takes cases from,
// and a way on that had no words gets some. A change that is only words on a card draws nothing, and a way on with two choices
// now says so. On the pilots flow with the cards its parts would come from.
import assert from 'node:assert';
import type { Try } from '../src/kit/process/engine/tries.ts';
import { boardTries } from '../src/kit/process/views/tryBoard.ts';
import { runAll, type Tried, tryOut } from '../src/kit/process/views/tryRun.ts';
import { readTriedChanges, triedQuestion } from '../src/shared/triedChanges.ts';
import { checks } from './support/checks.ts';
import { flowCards } from './support/flowCards.ts';
import { readFlow } from './support/readFlow.ts';

const flow = readFlow(flowCards('pilots').flow);
const LEGAL: Try = { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 6, per: 'week' } };
const SHARE: Try = { kind: 'share', step: 'triage', choice: 'Send back for detail', of: 0.15 };
const LOW: Try = { kind: 'route', step: 'assessment', choice: 'Pass on', to: 'approved', words: 'Low risk', of: 0.5 };
const LIGHT: Try = { kind: 'route', step: 'security', to: 'decide', words: 'Light touch', of: 0.25 };
const tried = (...tries: Try[]): Tried[] => tries.map((t, key) => ({ key, try: t, withRule: false }));
const sent = (...tries: Try[]) => boardTries(tryOut(runAll(flow), tried(...tries)));

const c = checks();

await c.check('a limit has the person’s cards and the cards that said what they took on, and draws nothing', () => {
  const [one] = sent(LEGAL);
  assert.equal(one?.what, 'Legal handles 6 a week');
  assert.equal(one?.was, 'Was 3 a week');
  assert.deepEqual(one?.cards, ['lane-legal', 'legal-load']);
  assert.ok(one && !('draw' in one), 'it is words on a card');
});

await c.check(
  'a share has the step, the wires of the choices that change and the cards that said it, and says the wires’ words',
  () => {
    const [one] = sent(SHARE);
    assert.equal(one?.what, 'Send back for detail 15% of the time');
    assert.deepEqual(one?.cards, ['triage', 'detail', 'assessment', 'triage-sent-back']);
    assert.equal(
      one?.draw,
      'Say how often on the wires from Triage the idea (card triage): “Send back for detail, 15%”, or in the card that says how often.',
    );
    // when every choice has a number they all change, and each is said as its wire says it
    const everyone = {
      ...flow,
      moves: flow.moves.map(m => (m.id === 'triage-assess' ? { ...m, share: { of: 0.45, cards: ['x'] } } : m)),
    };
    const [all] = boardTries(tryOut(runAll(everyone), tried(SHARE)));
    assert.equal(
      all?.draw,
      'Say how often on the wires from Triage the idea (card triage): “Send back for detail, 15%”, “Decline, 26.2%” and “Pass on, 58.8%”, or in the card that says how often.',
    );
  },
);

await c.check(
  'a shorter way draws a wire with its words and share, and says what the wire it takes cases from now says',
  () => {
    const [one] = sent(LOW);
    assert.equal(
      one?.what,
      'Half of the ideas that take “Pass on” at Assess the pilot go straight to Pilot approved, as “Low risk”',
    );
    assert.deepEqual(
      one?.cards,
      ['assessment', 'security', 'approved'],
      'the step, the wire it takes from, where it goes',
    );
    assert.equal(
      one?.draw,
      'Draw it: a Flow wire from Assess the pilot (card assessment) to Pilot approved (card approved) with the words “Low risk, 42.5%”; the wire for “Pass on” now says “Pass on, 42.5%”.',
    );
  },
);

await c.check('a way on with no words gets some when it becomes one of two', () => {
  const [one] = sent(LIGHT);
  assert.deepEqual(one?.cards, ['security', 'legal', 'decide']);
  assert.equal(
    one?.draw,
    'Draw it: a Flow wire from Review its security (card security) to Decide at the board (card decide) with the words “Light touch, 25%”; the wire from Review its security (card security) to Review it for legal (card legal) gets the words “Review it for legal”, since Review its security has two ways on now.',
  );
});

await c.check(
  'the question says how a wire is drawn when a change is one, and each change is in the order it was tried',
  () => {
    const list = sent(LEGAL, SHARE, LOW);
    assert.deepEqual(
      list.map(t => t.try.kind),
      ['limit', 'share', 'route'],
    );
    const asked = triedQuestion(list).sent;
    assert.ok(
      asked.startsWith(
        'Put these on the board: Legal handles 6 a week; Send back for detail 15% of the time; Half of the ideas',
      ),
    );
    assert.ok(asked.includes('\n1. Legal handles 6 a week (Was 3 a week). From the cards: lane-legal, legal-load.\n'));
    assert.match(asked, /"connect": \[\{"a": "card id", "b": "card id", "kind": "flow"\}\]/);
    const words = triedQuestion(sent(LEGAL)).sent;
    assert.ok(!words.includes('"connect"') && !words.includes('Draw it'), 'a limit is asked as a number is');
    const back = readTriedChanges(JSON.parse(JSON.stringify(list)));
    assert.deepEqual(back, { kind: 'ok', tries: list }, 'and what is sent is read back whole');
  },
);

await c.check(
  'a change that did nothing is not sent, and a route after a share is drawn on the flow the share made',
  () => {
    assert.deepEqual(sent({ kind: 'share', step: 'triage', choice: 'Decline', of: 0.2 }), []);
    const after = sent(SHARE, {
      kind: 'route',
      step: 'triage',
      choice: 'Pass on',
      to: 'security',
      words: 'Obvious',
      of: 0.4,
    });
    assert.equal(
      after[1]?.draw,
      'Draw it: a Flow wire from Triage the idea (card triage) to Review its security (card security) with the words “Obvious, 26%”; the wire for “Pass on” now says “Pass on, 39%”.',
    );
  },
);

c.done();
console.log('FLOW VOLUME BOARD OK');
