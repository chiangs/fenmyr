// A board as a newer Fenmyr might write it: every kind of card, a wire, a prototype and the board itself each hold a field
// this build doesn't know, and some known fields hold a value it doesn't know. Whatever this build does to such a board,
// what it writes back keeps both, so a computer on an older version can't wipe a newer one's work.

import { BOARD_FORMAT } from '../../src/shared/boardFormat.ts';
import { allCardTypes } from '../../src/shared/cardTypes.ts';

export const STRAY = { kept: ['as', 'written', 1], deep: { on: true } };

// what each kind of card needs to be read as one, and the values a newer build gave fields this one knows
const NEEDS: Record<string, Record<string, unknown>> = {
  colour: { hex: '#e88a24' },
  image: { src: 'stamps/myra-happy.png' },
  collection: { kids: [], kanban: true, colNames: ['To do'], colOf: {} },
  drawing: {
    pts: [
      [0, 0],
      [10, 10],
    ],
    ow: 10,
    oh: 10,
  },
  penShape: {
    pts: [
      { x: 0, y: 0, stray: STRAY },
      { x: 10, y: 10 },
    ],
    ow: 10,
    oh: 10,
  },
  checklist: { items: [{ t: 'one', stray: STRAY }] },
  doc: { title: 'Doc', role: 'future', doc: { type: 'doc', stray: STRAY, content: [] } },
  section: { name: 'Part', look: 'future' },
};
/** A field a known part holds with a value only a newer build knows, by kind of card. */
const NEWER: Record<string, Record<string, unknown>> = { doc: { role: 'future' }, section: { look: 'future' } };
const NEWER_WIRE = { arrow: 'start' };
const NEWER_PROTO = { stack: 'future', device: 'future' };

export const strayTypes = () => allCardTypes().filter(t => t !== 'unknown');

function strayCard(type: string, id = `c-${type}`, x = 0) {
  return { id, type, x, y: 0, w: 200, h: 120, stray: STRAY, ...NEEDS[type] };
}

export function strayBoard(id = 'stray', proto?: { dir: string }) {
  const cards = strayTypes().map((t, i) => strayCard(t, `c-${t}`, (i % 6) * 240));
  for (const [i, c] of cards.entries()) c.y = Math.floor(i / 6) * 160;
  return {
    id,
    v: BOARD_FORMAT,
    name: 'Stray',
    stray: STRAY,
    cards,
    tray: [strayCard('note', 't-note')],
    wires: [{ id: 'w1', a: 'c-note', b: 'c-image', stray: STRAY, ...NEWER_WIRE }],
    trayWires: [],
    view: { x: 0, y: 0, z: 1, stray: STRAY },
    palette: [{ hex: '#e88a24', stray: STRAY }],
    ...(proto ? { kind: 'prototype', proto: { ...proto, stray: STRAY, ...NEWER_PROTO } } : {}),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rec = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null ? Object(x) : {});
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** What of the stray board's fields and values `cards` has lost, by card type, for any card of the type that is there. */
export function lostFromCards(cards: unknown, types = strayTypes()): string[] {
  const lost: string[] = [];
  for (const type of types) {
    const c = list(cards)
      .map(rec)
      .find(c => c.type === type);
    if (!c) {
      lost.push(`${type}: no card`);
      continue;
    }
    if (!same(c.stray, STRAY)) lost.push(`${type}: its own field`);
    for (const [k, v] of Object.entries(NEWER[type] ?? {}))
      if (!same(c[k], v)) lost.push(`${type}: ${k} ${JSON.stringify(c[k])}`);
    if (type === 'checklist' && !same(rec(list(c.items)[0]).stray, STRAY)) lost.push('checklist: an item’s field');
    if (type === 'penShape' && !same(rec(list(c.pts)[0]).stray, STRAY)) lost.push('penShape: a point’s field');
    if (type === 'doc' && !same(rec(c.doc).stray, STRAY)) lost.push('doc: a field of its words');
  }
  return lost;
}

/** What a written stray board has lost: its cards', and its own, its wire's, its view's, its palette's and its prototype's. */
export function lostFromBoard(written: unknown, proto = false): string[] {
  const b = rec(written),
    wire = rec(list(b.wires).find(w => rec(w).id === 'w1')),
    lost = lostFromCards(b.cards);
  if (!same(b.stray, STRAY)) lost.push('board: its own field');
  if (!same(rec(list(b.tray)[0]).stray, STRAY)) lost.push('Unsorted: a card’s field');
  if (!same(wire.stray, STRAY)) lost.push('wire: its own field');
  if (!same(wire.arrow, NEWER_WIRE.arrow)) lost.push(`wire: arrow ${JSON.stringify(wire.arrow)}`);
  if (!same(rec(b.view).stray, STRAY)) lost.push('view: its own field');
  if (!same(rec(list(b.palette)[0]).stray, STRAY)) lost.push('palette: a colour’s field');
  if (proto) {
    const p = rec(b.proto);
    if (!same(p.stray, STRAY)) lost.push('prototype: its own field');
    for (const [k, v] of Object.entries(NEWER_PROTO))
      if (!same(p[k], v)) lost.push(`prototype: ${k} ${JSON.stringify(p[k])}`);
  }
  return lost;
}
