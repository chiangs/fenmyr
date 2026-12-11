// The kind the next wire starts with is kept with the settings and read back when the app starts: Flow and Hierarchy
// are, and anything else in its place leaves the next wire Plain. A Flow wire is born with its arrowhead, a Hierarchy
// one angled.
import assert from 'node:assert';
import { note } from './support/angledKit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { wireKit } from './support/wireKit.ts';

const board = {
  id: 'style',
  name: 'Style',
  color: 'sky',
  cards: [note('A', 0, 0), note('B', 500, 0), note('C', 0, 300)],
  links: [],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const c = checks();

// an app whose settings hold this wire style, one wire drawn in it, and the wire it made
const drawnWith = async (wireStyle: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'style', settings: { wireStyle } });
  const wire = await wireKit(l.page).drawWire('A', 'B');
  assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
  await l.close();
  return wire;
};

await c.check('a Flow kept in the settings starts the next wire as Flow, with its arrowhead and no angle', async () => {
  const { id, a, b, ...rest } = await drawnWith({ kind: 'flow' });
  assert.deepStrictEqual(rest, { kind: 'flow', arrow: true });
});

await c.check('a Hierarchy kept in the settings starts the next wire as Hierarchy, angled', async () => {
  const { id, a, b, ...rest } = await drawnWith({ kind: 'hierarchy', angled: true, w: 4 });
  assert.deepStrictEqual(rest, { kind: 'hierarchy', angled: true, w: 4 });
});

await c.check('a kind the settings hold that is not Flow or Hierarchy leaves the next wire Plain', async () => {
  for (const kind of ['sequence', 'plain', 3, '']) {
    const { id, a, b, ...rest } = await drawnWith({ kind, w: 4 });
    assert.deepStrictEqual(rest, { w: 4 }, `a kind of ${JSON.stringify(kind)} gives the wire no kind`);
  }
});

c.done();
console.log('WIRE KIND STYLE OK');
