// What the line under Simulate's count says of a model at the edge of keeping up, with no app: when cases kept piling up in more
// than 1 in 10 and fewer than 9 in 10 of its 20 long runs, it says so and in how many, with no count and no "far more" or "far
// fewer" beside it. It never says cases keep piling up when the headline above it says they don't. A backlog on a desk that
// keeps up is still far more than what the desk settles at.
import assert from 'node:assert';
import { type Settled, settledAt } from '../src/kit/process/engine/settles.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { growing } from '../src/kit/process/views/simLines.ts';
import { countSaid, type Said } from '../src/kit/process/views/simSaid.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { desk } from './support/deskFlow.ts';
import { settlesOf } from './support/settlesOf.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
type Board = { done: Done; settled: Settled; said: Said; headline: string };
const boardOf = (o: Parameters<typeof desk>[0]): Board => {
  const done = must(doneAll(desk(o)));
  const settled = must(settlesOf(done));
  return { done, settled, said: must(countSaid(done, settled)), headline: sayOf(done).headline };
};

await c.check('more than 1 in 10 and fewer than 9 in 10 of the long runs growing is the edge', () => {
  const kind = (grew: number) => settledAt(Array.from({ length: 20 }, (_, i) => ({ count: 10, grows: i < grew }))).kind;
  assert.deepEqual([2, 3, 17, 18].map(kind), ['settles', 'edge', 'edge', 'never']);
});

await c.check('a model at the edge says in how many of its long runs cases piled up, with no count and no gap', () => {
  // the first grew in 17 of 20 and read "settles at about 16. That is far more", the second in 3 and read "far fewer"
  const boards: [Parameters<typeof desk>[0], number, number][] = [
    [{ perWeek: 1, hours: 40, going: 2 }, 2, 17],
    [{ perWeek: 4.25, going: 13 }, 13, 3],
  ];
  for (const [o, going, grew] of boards) {
    const { said, headline } = boardOf(o);
    assert.deepEqual(said, {
      line: `People say about ${going} cases are in progress. Started empty and left to run, this model is at the edge of keeping up: cases kept piling up in ${grew} of its 20 long runs, so it has no steady count to set beside that.`,
    });
    assert.equal(headline, 'Cases wait longest for Desk');
  }
});

await c.check(
  'a desk a little over its load says it doesn’t quite keep up until the headline’s runs show the line growing',
  () => {
    // from under its load to well over it: each board's two lines agree on whether cases keep piling up
    const seen = new Set<string>();
    for (const perWeek of [1, 1.05, 1.1, 1.15, 1.2]) {
      const { done, settled, said, headline } = boardOf({ perWeek, hours: 40, going: 2 });
      const grows = growing(done.flow, done.over).length > 0;
      assert.equal(/pile up in front of/.test(headline), grows);
      assert.equal(/never settles, as cases keep piling up, so/.test(said.line), settled.kind === 'never' && grows);
      if (settled.kind !== 'never') continue;
      seen.add(grows ? 'both' : 'long runs only');
      if (!grows)
        assert.equal(
          said.line,
          'People say about 2 cases are in progress. Started empty and left to run, this model doesn’t quite keep up: cases pile up over its long runs, though not in the 26 weeks above, so it has no steady count to set beside that.',
        );
    }
    assert.deepEqual([...seen], ['long runs only', 'both'], 'in that order as more come in');
  },
);

await c.check('weeks that differ from the rest make the two lines differ, and the count line says so of both', () => {
  const start = 'People say about 4 cases are in progress. Started empty and left to run';
  const past = `${start} past the 26 weeks above, in which cases pile up, this model`;
  // busy to the end of the weeks shown, so cases pile up in them, and the long runs are mostly after them
  const settles = boardOf({ perWeek: 3, going: 4, busy: { fromWeek: 5, toWeek: 26, perWeek: 8 } });
  const edge = boardOf({ perWeek: 4, going: 4, busy: { fromWeek: 10, toWeek: 26, perWeek: 6 } });
  assert.deepEqual([settles.headline, edge.headline], Array(2).fill('Cases pile up in front of Desk'));
  assert.deepEqual([settles.settled.kind, edge.settled.kind], ['settles', 'edge']);
  assert.equal(settles.said.line, `${past} settles at about 1.`);
  assert.ok(
    edge.said.line.startsWith(`${past} is at the edge of keeping up: cases kept piling up in `),
    edge.said.line,
  );
  // quiet from week 9, so a backlog is worked off in the weeks shown, and more come in than the desk can take after them
  const quiet = boardOf({ perWeek: 6, going: 50, busy: { fromWeek: 9, toWeek: 26, perWeek: 3 } });
  assert.equal(quiet.headline, 'Cases wait longest for Desk');
  assert.equal(
    quiet.said.line,
    'People say about 50 cases are in progress. Started empty and left to run, this model doesn’t quite keep up: cases pile up over its long runs, though not in the 26 weeks above, so it has no steady count to set beside that.',
  );
});

await c.check('a backlog on a desk that keeps up is still far more than it settles at', () => {
  const { said, headline } = boardOf({ perWeek: 4, going: 50 });
  assert.match(said.line, /this model settles at about 4\.$/);
  assert.match(must(said.gap), /^That is far fewer/);
  assert.equal(headline, 'Cases wait longest for Desk', 'and the headline doesn’t say cases pile up');
});

c.done();
