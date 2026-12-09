// In every theme a card's accessible name says what it is and, when it has a colour, the colour's name, so a person who
// can't see the colour gets the cue that Clear and Lantern print on the card. The name is the same in every theme: the
// label is drawn only in some, the name is not. In Node, on a page from tests/support/nodePage.ts: a card is a group
// named by its aria-label, which a browser takes over anything the card draws, CSS content included, so the name is
// the attribute the board draws each card with, and a theme, which only changes the classes on <body>, leaves it as it is.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { renderCard } from '../src/web/canvas/render.ts';
import { initSession } from '../src/web/core/base.ts';
import { initDom } from '../src/web/core/dom.ts';
import { session } from '../src/web/core/state.ts';
import { initIcons } from '../src/web/icons.ts';
import { THEMES } from '../src/web/settings/themes.ts';

initIcons();
initDom();
initSession();

const at = (id: string, x: number) => ({ id, x, y: 100, w: 200, h: 120, r: 0 });
const NAMES: [id: string, name: string][] = [
  ['butter', 'Note, Cloudberry'],
  ['mint', 'Note, Moss'],
  ['sky', 'Checklist, Fjord'],
  ['plain', 'Note'],
];
const cards: Card[] = [
  { ...at('butter', 0), type: 'note', color: 'butter', body: 'hello' },
  { ...at('mint', 260), type: 'note', color: 'mint', body: 'there' },
  { ...at('sky', 520), type: 'checklist', color: 'sky', items: [{ t: 'one', done: false }] },
  { ...at('plain', 780), type: 'note', body: 'no colour' },
];
session.board = { id: 'b', name: 'B', cards, wires: [], tray: [] };
for (const c of cards) renderCard(c);

const nameOf = (id: string) => {
  const el = document.querySelector(`#cards [data-id="${id}"]`);
  return el?.getAttribute('role') === 'group'
    ? el.getAttribute('aria-label')
    : `not a group: ${el?.getAttribute('role')}`;
};
for (const t of THEMES) {
  const name = t.id.replace(/-(light|dark)$/, '');
  document.body.className = '';
  document.body.classList.toggle('dark', t.mode === 'dark');
  if (name !== 'default') document.body.classList.add(`theme-${name}`);
  for (const [id, expected] of NAMES) assert.strictEqual(nameOf(id), expected, `${t.id}: the ${id} card's name`);
}
console.log('CARD NAMES OK');
