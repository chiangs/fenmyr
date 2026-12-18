// Who said a number of the flow's simulation (its volume, a field's mix, a move's share, a person's handles and meets) when no
// card did, and the controls that set each: a number the person gave in a request reads as said, one a control sets is the
// person's own, and one with neither is a guess; each key of a control sets one, where the flow has none too, takes it away on
// null, is refused with why, and never undoes one the person moved. The words that say them are in flowNumberWords.ts. No app
// runs.
import assert from 'node:assert';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { controlValues } from '../src/kit/process/engine/tweaks.ts';
import { checks } from './support/checks.ts';
import { flow, NUMBERED, ok, plain, refused, set } from './support/numbered.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit, type Raw, sim } from './support/simFlow.ts';

const c = checks();

const errorsOf = (p: Parsed) => {
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};

await c.check('a number the request gave reads with its source and no card, and is no guess', () => {
  const asked = read(
    [
      (f: Raw) => ({ ...f, volume: { perWeek: 6, source: 'request' } }),
      (f: Raw) => edit(f, 'fields', 'amount', { mix: { from: 20, to: 900, source: 'request' } }),
      (f: Raw) => edit(f, 'moves', 'review-refused', { share: { of: 0.1, source: 'request' } }),
      (f: Raw) => edit(f, 'people', 'lead', { handles: { cases: 3, per: 'week', source: 'request' } }),
      (f: Raw) => edit(f, 'people', 'boss', { meets: { everyWeeks: 4, upTo: 10, source: 'request' } }),
    ].reduce((x, add) => add(x), sim()),
  );
  assert.deepEqual(asked.volume, { perWeek: 6, weeks: 26, one: 'case', many: 'cases', cards: [], source: 'request' });
  assert.deepEqual(asked.moves.find(m => m.id === 'review-refused')?.share, { of: 0.1, cards: [], source: 'request' });
  const found = assumptions(asked);
  const of = (kind: string, id?: string) =>
    found.find(a => a.kind === kind && (id === undefined || ('id' in a && a.id === id)));
  const [volume, amount, lead, boss] = [of('volume'), of('field', 'amount'), of('handles'), of('meets')];
  assert.deepEqual([volume?.kind, volume?.guess, volume?.source, volume?.cards], ['volume', false, 'request', []]);
  assert.deepEqual([amount?.kind, amount?.guess, amount?.source], ['field', false, 'request']);
  assert.deepEqual([lead?.kind, lead?.guess, lead?.source], ['handles', false, 'request']);
  assert.deepEqual([boss?.kind, boss?.guess, boss?.source], ['meets', false, 'request']);
  const refuse = found.find(a => a.kind === 'choice' && a.id === 'review' && a.choice === 'Refuse');
  assert.deepEqual([refuse?.guess, refuse?.source], [false, 'request']);
  const refuseShare = sharesAt(asked, 'review').find(s => s.choice === 'Refuse');
  assert.deepEqual([refuseShare?.from, refuseShare?.cards], ['request', []]);
});

await c.check('a number with neither a card nor a source is a guess, and a card or a source said it', () => {
  const nobody = read(
    edit({ ...sim(), volume: { perWeek: 4 } }, 'people', 'lead', { handles: { cases: 2, per: 'day' } }),
  );
  const found = assumptions(nobody);
  assert.equal(found.find(a => a.kind === 'volume')?.guess, true);
  assert.equal(found.find(a => a.kind === 'handles')?.guess, true);
  const told = assumptions(flow);
  assert.equal(told.find(a => a.kind === 'volume')?.guess, false, 'a card said it');
  assert.equal(told.find(a => a.kind === 'volume')?.source, undefined, 'and it names no source');
});

await c.check('a source other than "request" is refused, and says what to write', () => {
  const why = 'source must be "request", for a number the person gave in the request and no card says, or left out';
  for (const bad of ['control', 'you', true, 1, null]) {
    const errors = errorsOf(parseFlow({ ...sim(), volume: { perWeek: 6, source: bad } }));
    assert.ok(errors.includes(`volume: ${why}`), `${JSON.stringify(bad)}: ${errors.join('; ')}`);
  }
  const share = errorsOf(parseFlow(edit(sim(), 'moves', 'review-done', { share: { of: 0.5, source: 'control' } })));
  assert.ok(share.includes(`moves.review-done.share: ${why}`), share.join('; '));
  const handles = errorsOf(
    parseFlow(edit(sim(), 'people', 'lead', { handles: { cases: 1, per: 'day', source: 'x' } })),
  );
  assert.ok(handles.includes(`people.lead.handles: ${why}`), handles.join('; '));
});

await c.check('a flow with no numbers is left as it was by every control that does not name one', () => {
  assert.deepEqual(set(plain, {}).flow, plain);
  assert.equal('volume' in plain, false);
});

await c.check(
  'flow.volume.perWeek sets how many start in a week, where the flow has none too, and null or 0 takes it away',
  () => {
    assert.deepEqual(ok({ 'flow.volume.perWeek': 8 }).volume, {
      perWeek: 8,
      weeks: 26,
      one: 'request',
      many: 'requests',
      cards: ['intake'],
      source: 'control',
    });
    assert.deepEqual(ok({ 'flow.volume.perWeek': 2.5 }).volume?.perWeek, 2.5, 'a fraction is fine');
    assert.deepEqual(ok({ 'flow.volume.perWeek': 5 }, plain).volume, {
      perWeek: 5,
      weeks: 26,
      one: 'case',
      many: 'cases',
      cards: [],
      source: 'control',
    });
    for (const gone of [null, 0]) assert.equal('volume' in ok({ 'flow.volume.perWeek': gone }), false, `${gone}`);
    assert.deepEqual(flow.volume?.perWeek, 6, 'the flow it was given is as it was');
  },
);

await c.check('flow.volume.weeks sets how many weeks, and null or 0 goes back to 26', () => {
  assert.deepEqual(ok({ 'flow.volume.weeks': 12 }).volume, { ...flow.volume, weeks: 12, source: 'control' });
  const long = read({ ...NUMBERED, volume: { perWeek: 2, weeks: 40, cards: ['intake'] } });
  for (const away of [null, 0]) assert.equal(ok({ 'flow.volume.weeks': away }, long).volume?.weeks, 26, `${away}`);
  refused({ 'flow.volume.weeks': 5 }, 'has no volume to give weeks to: set flow.volume.perWeek first', plain);
});

await c.check('a volume of more than 2000 cases, or of a number nobody could mean, is refused with why', () => {
  const need = 'needs a number above 0, how many cases start in a week, or null to take it away';
  for (const bad of ['six', -1, true, Number.NaN]) refused({ 'flow.volume.perWeek': bad }, need);
  refused(
    { 'flow.volume.perWeek': 100 },
    '26 weeks of 100 a week make 2600 cases on average, and at most 2000 are made: lower it',
  );
  const busy = read({ ...NUMBERED, volume: { perWeek: 30, weeks: 26, cards: ['intake'] } });
  refused(
    { 'flow.volume.weeks': 104 },
    '104 weeks of 30 a week make 3120 cases on average, and at most 2000 are made: lower it',
    busy,
  );
  for (const bad of ['six', 2.5, 105, -3]) {
    const out = set(flow, { 'flow.volume.weeks': bad });
    assert.deepEqual(out.ignored, ['flow.volume.weeks: needs a whole number of weeks from 1 to 104, or null for 26']);
  }
});

await c.check(
  'flow.moves.<id>.share sets how often a choice is made, on every move that says it, and null takes it away',
  () => {
    const out = ok({ 'flow.moves.review-check.share': 0.3 });
    assert.deepEqual(out.moves.find(m => m.id === 'review-check')?.share, {
      of: 0.3,
      cards: ['said'],
      source: 'control',
    });
    // Pass is carried by two moves, one of which says its share: the control sets the one that says it
    const pass = ok({ 'flow.moves.review-done.share': 0.4 });
    assert.deepEqual(pass.moves.find(m => m.id === 'review-sign')?.share, {
      of: 0.4,
      cards: ['pass-card'],
      source: 'control',
    });
    assert.equal(pass.moves.find(m => m.id === 'review-done')?.share, undefined, 'the other has none still');
    // where nobody said, the move that is named is given it
    const first = ok({ 'flow.moves.sign-done.share': 0.7 });
    assert.deepEqual(first.moves.find(m => m.id === 'sign-done')?.share, { of: 0.7, cards: [], source: 'control' });
    assert.deepEqual(
      sharesAt(first, 'sign').map(s => [s.choice, s.share, s.from]),
      [
        ['Sign', 0.7, 'control'],
        ['Hold', 0.3, 'rest'],
      ],
    );
    const gone = ok({ 'flow.moves.review-done.share': null });
    assert.equal(gone.moves.find(m => m.id === 'review-sign')?.share, undefined, 'the choice has none now');
    assert.equal(gone.moves.find(m => m.id === 'review-check')?.share?.of, 0.2, 'and the others keep theirs');
    assert.equal(ok({ 'flow.moves.review-check.share': 0 }).moves.find(m => m.id === 'review-check')?.share?.of, 0);
  },
);

await c.check(
  'a share that is no number from 0 to 1, or has no choice, or would make a step pass 1, is refused with why',
  () => {
    const need = 'needs a number from 0 to 1 (0.35 for 35%), or null to take it away';
    for (const bad of [1.2, -0.1, '35%', true, Number.NaN]) refused({ 'flow.moves.review-check.share': bad }, need);
    refused(
      { 'flow.moves.check-review.share': 0.5 },
      'has no choice to give a share to: only a move with a choice has one',
    );
    refused({ 'flow.moves.nowhere.share': 0.5 }, 'names no move nowhere');
    // Pass 0.5 and Send back 0.2 are 0.7: Refuse to 0.4 makes 1.1, and to 0.3 makes exactly 1
    refused(
      { 'flow.moves.review-refused.share': 0.4 },
      'would make the shares of the choices at Review add up to 110%, more than 100%: lower another choice first',
    );
    assert.equal(
      ok({ 'flow.moves.review-refused.share': 0.3 }).moves.find(m => m.id === 'review-refused')?.share?.of,
      0.3,
    );
    assert.equal(ok({ 'flow.moves.review-check.share': 0.1 }).moves.find(m => m.id === 'review-check')?.share?.of, 0.1);
  },
);

await c.check(
  'flow.people.<id>.handles sets what a role begins at most, where it has none too, and null or 0 takes it away',
  () => {
    const lead = (f: Flow) => f.people.find(p => p.id === 'lead')?.handles;
    assert.deepEqual(lead(ok({ 'flow.people.lead.handles.cases': 5 })), {
      cases: 5,
      per: 'week',
      cards: ['lead-load'],
      source: 'control',
    });
    assert.deepEqual(lead(ok({ 'flow.people.lead.handles.per': 'day' })), {
      cases: 3,
      per: 'day',
      cards: ['lead-load'],
      source: 'control',
    });
    // where the person has none, a control makes one of the least that reads: one case, a week
    const clerk = (f: Flow) => f.people.find(p => p.id === 'clerk')?.handles;
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.handles.cases': 4 })), {
      cases: 4,
      per: 'week',
      cards: [],
      source: 'control',
    });
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.handles.per': 'day' })), {
      cases: 1,
      per: 'day',
      cards: [],
      source: 'control',
    });
    const both = { cases: 4, per: 'day', cards: [], source: 'control' };
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.handles.cases': 4, 'flow.people.clerk.handles.per': 'day' })), both);
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.handles.per': 'day', 'flow.people.clerk.handles.cases': 4 })), both);
    for (const key of ['cases', 'per'])
      for (const gone of [null, 0])
        assert.equal(lead(ok({ [`flow.people.lead.handles.${key}`]: gone })), undefined, `${key} ${gone}`);
  },
);

await c.check(
  'a handles that is no whole number above 0, or no day or week, or meets alongside, is refused with why',
  () => {
    const cases = 'needs a whole number above 0, how many cases the role begins at most, or null to take it away';
    for (const bad of ['many', 2.5, -1, true]) refused({ 'flow.people.lead.handles.cases': bad }, cases);
    for (const bad of ['month', 3, true])
      refused({ 'flow.people.lead.handles.per': bad }, 'needs "day" or "week", or null to take it away');
    refused({ 'flow.people.nobody.handles.cases': 2 }, 'names no person nobody');
    refused(
      { 'flow.people.boss.handles.cases': 2 },
      'has meets, and a role has handles or meets, not both: take meets away first',
    );
    refused({ 'flow.people.lead.handles.each': 2 }, 'names nothing a control can change (people.handles.each)');
  },
);

await c.check(
  'flow.people.<id>.meets sets when a role meets and what it takes, where it has none too, and null or 0 takes it away',
  () => {
    const boss = (f: Flow) => f.people.find(p => p.id === 'boss')?.meets;
    assert.deepEqual(boss(ok({ 'flow.people.boss.meets.everyWeeks': 2 })), {
      everyWeeks: 2,
      upTo: 10,
      cards: ['boss-meets'],
      source: 'control',
    });
    assert.deepEqual(boss(ok({ 'flow.people.boss.meets.upTo': 12 })), {
      everyWeeks: 4,
      upTo: 12,
      cards: ['boss-meets'],
      source: 'control',
    });
    const clerk = (f: Flow) => f.people.find(p => p.id === 'clerk')?.meets;
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.meets.everyWeeks': 3 })), {
      everyWeeks: 3,
      upTo: 1,
      cards: [],
      source: 'control',
    });
    const both = { everyWeeks: 3, upTo: 6, cards: [], source: 'control' };
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.meets.everyWeeks': 3, 'flow.people.clerk.meets.upTo': 6 })), both);
    assert.deepEqual(clerk(ok({ 'flow.people.clerk.meets.upTo': 6, 'flow.people.clerk.meets.everyWeeks': 3 })), both);
    for (const key of ['everyWeeks', 'upTo'])
      for (const gone of [null, 0])
        assert.equal(boss(ok({ [`flow.people.boss.meets.${key}`]: gone })), undefined, `${key} ${gone}`);
    const every = 'needs a whole number of weeks from 1 to 52, how often they meet, or null to take it away';
    for (const bad of ['monthly', 1.5, 53, -2]) refused({ 'flow.people.boss.meets.everyWeeks': bad }, every);
    const upTo = 'needs a whole number above 0, how many cases they take at a meeting, or null to take it away';
    for (const bad of ['ten', 2.5, -1]) refused({ 'flow.people.boss.meets.upTo': bad }, upTo);
    refused(
      { 'flow.people.lead.meets.everyWeeks': 2 },
      'has handles, and a role has meets or handles, not both: take handles away first',
    );
  },
);

await c.check('controls that make room for each other all count, whichever is listed first', () => {
  const bothWays = (tweaks: Record<string, unknown>) => {
    const there = ok(tweaks);
    assert.deepEqual(ok(Object.fromEntries(Object.entries(tweaks).toReversed())), there);
    return there;
  };
  bothWays({ 'flow.moves.review-done.share': 0.75, 'flow.moves.review-check.share': 0.1 });
  const volume = { 'flow.volume.weeks': 10, 'flow.volume.perWeek': 4 };
  assert.deepEqual(ok(volume, plain).volume?.weeks, 10, 'weeks come before the volume they are of');
  const boss = bothWays({ 'flow.people.boss.handles.cases': 2, 'flow.people.boss.meets.everyWeeks': null });
  assert.equal(boss.people.find(p => p.id === 'boss')?.handles?.cases, 2);
  assert.equal(boss.people.find(p => p.id === 'boss')?.meets, undefined);
});

await c.check('a control still at the flow’s own value changes nothing, and never undoes one the person moved', () => {
  const same = {
    'flow.volume.perWeek': 6,
    'flow.volume.weeks': 26,
    'flow.moves.review-check.share': 0.2,
    'flow.moves.review-done.share': 0.5,
    'flow.people.lead.handles.cases': 3,
    'flow.people.lead.handles.per': 'week',
    'flow.people.boss.meets.everyWeeks': 4,
    'flow.people.boss.meets.upTo': 10,
  };
  assert.deepEqual(ok(same), flow, 'all as saved is the flow as it was');
  const entries = Object.entries({ ...same, 'flow.people.lead.handles.cases': 5, 'flow.people.boss.meets.upTo': 12 });
  const moved = ok(Object.fromEntries(entries));
  const back = ok(Object.fromEntries(entries.toReversed()));
  assert.deepEqual(moved.people, back.people, 'whichever is listed first');
  assert.equal(moved.people.find(p => p.id === 'lead')?.handles?.cases, 5);
  assert.equal(moved.people.find(p => p.id === 'lead')?.handles?.per, 'week');
  assert.equal(moved.people.find(p => p.id === 'boss')?.meets?.upTo, 12);
  assert.equal(moved.people.find(p => p.id === 'boss')?.meets?.everyWeeks, 4);
});

await c.check(
  'a number a control set is the person’s, no guess, and one set where there was a guess is no guess now',
  () => {
    const lead = (f: Flow) => assumptions(f).find(a => a.kind === 'handles' && a.id === 'lead');
    assert.deepEqual(
      [
        lead(ok({ 'flow.people.lead.handles.cases': 5 }))?.guess,
        lead(ok({ 'flow.people.lead.handles.cases': 5 }))?.source,
      ],
      [false, 'control'],
    );
    const guessed = read(
      edit(sim({ volume: { perWeek: 4 } }), 'people', 'lead', { handles: { cases: 2, per: 'day' } }),
    );
    assert.equal(lead(guessed)?.guess, true);
    const made = ok({ 'flow.people.lead.handles.cases': 3 }, guessed);
    assert.deepEqual([lead(made)?.guess, lead(made)?.source, lead(made)?.cards], [false, 'control', []]);
    const volume = assumptions(ok({ 'flow.volume.perWeek': 5 }, guessed)).find(a => a.kind === 'volume');
    assert.deepEqual([volume?.guess, volume?.source], [false, 'control']);
    const choice = assumptions(ok({ 'flow.moves.sign-done.share': 0.7 })).find(
      a => a.kind === 'choice' && a.id === 'sign',
    );
    assert.deepEqual([choice?.guess, choice?.source], [false, 'control']);
  },
);

await c.check(
  'a control that names nothing a number has, or names a part that is not there, is listed and changes nothing',
  () => {
    refused({ 'flow.volume.days': 3 }, 'names nothing a control can change (volume.days)');
    refused({ 'flow.people.lead.meets.each': 3 }, 'names nothing a control can change (people.meets.each)');
    const got = set(flow, { 'flow.volume': 3, 'flow.moves.share': 0.5, 'flow.people.lead.handles': 2 });
    assert.equal(got.ignored.length, 3);
    assert.deepEqual(got.flow, flow);
  },
);

await c.check(
  'controls saved with a flow, read back and applied, give the numbers the person left, and a run is the same',
  () => {
    const saved = {
      'flow.volume.perWeek': { kind: 'number', label: 'How many come in a week', value: 9, unit: '' },
      'flow.moves.review-check.share': { kind: 'custom', label: 'Send back', value: null },
      cases: { kind: 'custom', label: 'Cases', value: null },
    };
    const out = set(flow, controlValues(saved));
    assert.deepEqual(out.ignored, []);
    assert.equal(out.flow.volume?.perWeek, 9);
    assert.equal(out.flow.moves.find(m => m.id === 'review-check')?.share, undefined, 'a null kept takes it away');
    assert.deepEqual(
      flow.cases.map(k => runCase(out.flow, k)),
      flow.cases.map(k => runCase(flow, k)),
      'a case runs the same, since no number is used to run one',
    );
  },
);

await c.check('the kit’s own flow and the fixtures still read, with and without numbers', () => {
  assert.equal(parseFlow(sim()).kind, 'ok');
  assert.equal(parseFlow(NUMBERED).kind, 'ok');
});

c.done();
