// A volume's `arrive` (flow.ts), which says when in the week its cases come in: what parseFlow reads of it and what it
// refuses, with what to write. What a run does with it is tests/flowArrivals.ts. In Node, with no app.
import assert from 'node:assert';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { part, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const withArrive = (arrive: unknown): Raw => {
  const raw = pilotsRaw();
  part(raw, 'volume').arrive = arrive;
  return raw;
};

await c.check(
  'either way a volume says when its cases come in reads back as given, with its card or the request',
  () => {
    assert.deepEqual(readFlow(withArrive({ at: 'always', cards: ['queue'] })).volume?.arrive, {
      at: 'always',
      cards: ['queue'],
    });
    assert.deepEqual(readFlow(withArrive({ at: 'office', cards: ['queue'] })).volume?.arrive, {
      at: 'office',
      cards: ['queue'],
    });
    assert.deepEqual(readFlow(withArrive({ at: 'always', cards: [], source: 'request' })).volume?.arrive, {
      at: 'always',
      cards: [],
      source: 'request',
    });
  },
);

await c.check('a volume that says nothing of when has no arrive, and the rest of it is as it was', () => {
  const raw = pilotsRaw();
  delete part(raw, 'volume').arrive;
  const none = readFlow(raw).volume;
  assert.ok(none && !('arrive' in none));
  const said = readFlow(withArrive({ at: 'always', cards: ['queue'] })).volume;
  const { arrive: _, ...rest } = said ?? assert.fail('the volume is gone');
  assert.deepEqual(rest, none);
});

await c.check('anything else is refused with what to write', () => {
  for (const bad of [{ at: 'night' }, { at: 'always ' }, { cards: [] }, 'always', true, null, ['always']]) {
    const got = parseFlow(withArrive(bad));
    assert.ok(got.kind === 'bad', JSON.stringify(bad));
    assert.match(
      got.errors.join('\n'),
      /volume\.arrive: must be \{"at": "office"\} for cases that come in in the office day, or \{"at": "always"\} for any hour of any day/,
    );
  }
});

await c.check('a source that is not the request is refused as it is for every number', () => {
  const got = parseFlow(withArrive({ at: 'always', cards: [], source: 'control' }));
  assert.ok(got.kind === 'bad');
  assert.match(got.errors.join('\n'), /volume\.arrive: source must be "request"/);
});

c.done();
