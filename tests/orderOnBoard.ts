// The lists on a board whose order means something get order keys at save, in their order, and keep them: a second save
// changes nothing, a move changes the key of what moved, and an older build's moves are mended. A kanban column and a
// checklist item each get an id, and a copy of a card stands where it is put. Plain Node.
import assert from 'node:assert';
import { renewal, renewCard } from '../src/shared/freshIds.ts';
import { mintId } from '../src/shared/mintId.ts';
import type { Card, CardOf } from '../src/shared/model.ts';
import { keepOrder } from '../src/shared/orderOnBoard.ts';
import { checks } from './support/checks.ts';

const c = checks();
const at = { x: 0, y: 0, w: 100, h: 100 };
const board = () => {
  const cards: Card[] = [
    { id: 'a', type: 'note', ...at },
    { id: 'b', type: 'note', ...at },
    { id: 'c', type: 'note', ...at },
    { id: 'k', type: 'collection', ...at, kids: ['b', 'c'], kanban: true, colNames: ['To do', 'Doing', 'Done'] },
    { id: 'l', type: 'checklist', ...at, items: [{ t: 'one' }, { t: 'two' }, { t: 'three' }] },
  ];
  const tray: Card[] = [
    { id: 't1', type: 'note', ...at },
    { id: 't2', type: 'note', ...at },
  ];
  return { cards, tray };
};
const kanban = (b: ReturnType<typeof board>) => b.cards.find((x): x is CardOf<'collection'> => x.type === 'collection');
const list = (b: ReturnType<typeof board>) => b.cards.find((x): x is CardOf<'checklist'> => x.type === 'checklist');
const inOrder = (keys: readonly (string | undefined)[]) =>
  keys.every((k, i) => k !== undefined && (i === 0 || (keys[i - 1] ?? '') < k));
const snapshot = (x: unknown) => JSON.parse(JSON.stringify(x));

await c.check('every list gets keys in its order, and columns and items get ids', () => {
  const b = board();
  keepOrder(b);
  const k = kanban(b),
    l = list(b);
  assert(k && l);
  assert(inOrder(b.cards.map(x => x.ord)), 'the cards, back to front');
  assert(inOrder(b.tray.map(x => x.ord)), 'Unsorted');
  assert(inOrder(k.kids.map(id => k.kidOrd?.[id])), 'the cards in a collection');
  assert.strictEqual(new Set(k.colIds).size, 3, 'each column its own id');
  assert(inOrder((k.colIds ?? []).map(id => k.colOrd?.[id])), 'the columns');
  assert.strictEqual(new Set(l.items?.map(i => i.id)).size, 3, 'each item its own id');
  assert(inOrder((l.items ?? []).map(i => i.ord)), 'the items');
});

await c.check('saved again, nothing changes', () => {
  const b = board();
  keepOrder(b);
  const was = snapshot(b);
  keepOrder(b);
  assert.deepStrictEqual(snapshot(b), was);
});

await c.check('a move changes only the key of what moved', () => {
  const b = board();
  keepOrder(b);
  const was = snapshot(b);
  const [first] = b.cards.splice(0, 1);
  assert(first);
  b.cards.push(first);
  const k = kanban(b),
    l = list(b);
  assert(k && l);
  k.kids.reverse();
  const names = k.colNames ?? [],
    ids = k.colIds ?? [];
  [names[0], names[1]] = [names[1] ?? '', names[0] ?? ''];
  [ids[0], ids[1]] = [ids[1] ?? '', ids[0] ?? ''];
  l.items?.push(l.items.shift() ?? { t: '' });
  keepOrder(b);
  const changed = (now: Record<string, unknown>, then: Record<string, unknown>) =>
    Object.keys(now).filter(id => now[id] !== then[id]).length;
  const keysOf = (cards: { id: string; ord?: string }[]) => Object.fromEntries(cards.map(x => [x.id, x.ord]));
  assert.strictEqual(changed(keysOf(b.cards), keysOf(was.cards)), 1, 'one card');
  assert.strictEqual(changed(k.kidOrd ?? {}, was.cards[3].kidOrd), 1, 'one card in the collection');
  assert.strictEqual(changed(k.colOrd ?? {}, was.cards[3].colOrd), 1, 'one column');
  const items = (x: { id?: string; ord?: string }[]) => Object.fromEntries(x.map(i => [i.id, i.ord]));
  assert.strictEqual(changed(items(l.items ?? []), items(was.cards[4].items)), 1, 'one item');
  assert(inOrder(b.cards.map(x => x.ord)) && inOrder(k.kids.map(id => k.kidOrd?.[id])));
});

await c.check('a card taken out of a collection leaves no key behind in it', () => {
  const b = board();
  keepOrder(b);
  const k = kanban(b);
  assert(k);
  k.kids.pop();
  keepOrder(b);
  assert.deepStrictEqual(Object.keys(k.kidOrd ?? {}), k.kids);
});

await c.check('an older build’s move, which left the keys behind, is mended', () => {
  const b = board();
  keepOrder(b);
  const [last] = b.cards.splice(-1, 1);
  assert(last);
  b.cards.unshift(last);
  keepOrder(b);
  assert(inOrder(b.cards.map(x => x.ord)));
});

await c.check('a copy, which comes with its card’s keys, gets its own, and the card keeps its', () => {
  const b = board();
  keepOrder(b);
  const was = snapshot(b);
  const r = renewal(b.cards, mintId);
  b.cards.push(...b.cards.map(x => renewCard(x, r, mintId)));
  keepOrder(b);
  const keys = b.cards.map(x => x.ord);
  assert.deepStrictEqual(
    keys.slice(0, 5),
    was.cards.map((x: Card) => x.ord),
    'the cards keep theirs',
  );
  assert(inOrder(keys), 'and the copies come after them');
  const [k, copy] = b.cards.filter(x => x.type === 'collection');
  assert(k?.type === 'collection' && copy?.type === 'collection');
  assert.deepStrictEqual(Object.keys(copy.kidOrd ?? {}), copy.kids, 'the copy’s collection keys its own cards');
  assert.notDeepStrictEqual(copy.kids, k.kids);
  assert.deepStrictEqual(copy.colIds, k.colIds, 'and its columns keep their ids, as they are its own');
});

c.done();
