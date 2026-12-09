// The red of an overdue chip is never the only cue: it has its own icon and says "Overdue". A chip that turns overdue while
// the board is open gets both, and a chip that isn't overdue keeps the clock and no word. In Node, on a page from
// tests/support/nodePage.ts, with the clock and timers in the test's hands: the cards are drawn as the board draws them,
// and the timer the due reminders set turns the chip.
import './support/nodePage.ts';
import assert from 'node:assert';
import { mock } from 'node:test';
import type { Card } from '../src/shared/model.ts';
import { renderCard } from '../src/web/canvas/render.ts';
import { initSession } from '../src/web/core/base.ts';
import { initDom } from '../src/web/core/dom.ts';
import { appState, session } from '../src/web/core/state.ts';
import { dueIndex } from '../src/web/features/due.ts';
import { initIcons } from '../src/web/icons.ts';
import { checks } from './support/checks.ts';

const MINUTE = 6e4;
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date(2026, 5, 10, 12, 0).getTime() });
initIcons();
initDom();
initSession();
const c = checks();

const two = (n: number) => String(n).padStart(2, '0');
const local = (ms: number) => {
  const t = new Date(Date.now() + ms);
  return `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}T${two(t.getHours())}:${two(t.getMinutes())}`;
};
const note = (id: string, x: number, due: string): Card => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 200,
  h: 120,
  r: 0,
  color: 'white',
  body: id,
  due,
});
session.board = {
  id: 'b',
  name: 'B',
  cards: [note('later', 0, local(2 * 864e5)), note('soon', 260, local(30 * MINUTE)), note('over', 520, local(-864e5))],
  wires: [],
  tray: [],
};
// reminders wait for the greeting, as they do at start-up, so none is said here
appState.dueHold = true;
for (const card of session.board.cards) renderCard(card);
dueIndex(true);

const chip = (id: string) => {
  const el = document.querySelector(`#cards [data-id="${id}"] .due`);
  return el
    ? {
        cls: el.className.trim(),
        icon: el.querySelector('svg')?.getAttribute('data-ico') ?? '',
        text: (el.textContent ?? '').trim(),
      }
    : null;
};

await c.check('the overdue note has an overdue chip, with its own icon, that says so', () => {
  const over = chip('over');
  assert.strictEqual(over?.cls, 'due over');
  assert.strictEqual(over?.icon, 'warning');
  assert(over?.text.startsWith('Overdue ·'), `it says so (${over?.text})`);
});

await c.check('a chip that isn’t overdue keeps the clock and says nothing of being overdue', () => {
  for (const id of ['later', 'soon']) {
    const seen = chip(id);
    assert.strictEqual(seen?.icon, 'clock', `${id}: the clock`);
    assert(!seen?.text.includes('Overdue'), `${id}: no word (${seen?.text})`);
  }
  assert.strictEqual(chip('soon')?.cls, 'due soon', 'a note due within a day is soon');
});

await c.check('a chip that turns overdue gets the icon and the word, while a later note is untouched', () => {
  mock.timers.tick(31 * MINUTE);
  const turned = chip('soon');
  assert.strictEqual(turned?.cls, 'due over');
  assert.strictEqual(turned?.icon, 'warning');
  assert(turned?.text.startsWith('Overdue ·'), `and the word (${turned?.text})`);
  assert.strictEqual(chip('later')?.icon, 'clock');
});

mock.timers.reset();
c.done();
console.log('DUE CUES OK');
