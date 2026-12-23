// Clear and Lantern draw a 1.5 px outline in the border colour inside every card's frame, so a card's edge doesn't depend
// on its fill or shadow, and sit their cards straight: a tilted note shows no tilt until the tilt switch is turned on. A
// stamp keeps the tilt it was given in every theme, whatever the switch says. The outline doesn't change a card's size or
// where its words sit.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES, type Theme } from '../src/web/settings/themes.ts';
import { rgbOf } from '../src/web/ui/color.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const look = (t: Theme) => {
  const name = t.id.replace(/-(light|dark)$/, '');
  if (name === 'default') return { theme: t.mode };
  return t.mode === 'dark' ? { theme: 'dark', darkTheme: name } : { theme: 'light', lightTheme: name };
};
const note = { id: 'n', type: 'note', x: 0, y: 100, w: 220, h: 120, r: 6, color: 'sky', text: 'A tilted note' };
const stamp = {
  id: 's',
  type: 'stamp',
  x: 300,
  y: 100,
  w: 56,
  h: 56,
  r: 12,
  tilted: true,
  color: 'white',
  emoji: '⭐',
};
const board = { id: 'b', name: 'B', cards: [note, stamp], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

type Seen = { shadow: string; rotate: string; stampRotate: string; size: number[]; words: number[] };
const read = async (t: Theme): Promise<Seen> => {
  const app = await launch({ boards: [board], open: 'b', settings: { ...look(t), tilt: true } });
  const seen: Seen = await app.page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('#cards [data-id="n"]');
    const body = card?.querySelector<HTMLElement>('.card-content');
    return {
      shadow: card ? getComputedStyle(card.querySelector('.card-paper') ?? card).boxShadow : '',
      rotate: card ? getComputedStyle(card).rotate : '',
      stampRotate: getComputedStyle(document.querySelector<HTMLElement>('#cards [data-id="s"]') ?? document.body)
        .rotate,
      size: [card?.offsetWidth ?? 0, card?.offsetHeight ?? 0],
      words: [body?.offsetLeft ?? 0, body?.offsetTop ?? 0],
    };
  });
  await app.close();
  return seen;
};

const first = THEMES.find(t => t.id === 'default-light');
assert(first, 'Default is a theme');
const plain = await read(first);
for (const t of THEMES) {
  const seen = t.id === 'default-light' ? plain : await read(t);
  const ringed = seen.shadow.includes('1.5px') && seen.shadow.includes('inset');
  assert.strictEqual(ringed, t.outline, `${t.id}: the card ${t.outline ? 'has' : 'has no'} outline (${seen.shadow})`);
  if (t.outline) {
    const [r, g, b] = rgbOf(t.tokens.border);
    assert(
      seen.shadow.includes(`rgb(${r}, ${g}, ${b})`),
      `${t.id}: the outline is the border colour ${t.tokens.border} (${seen.shadow})`,
    );
  }
  assert.strictEqual(
    seen.rotate === 'none' || seen.rotate === '0deg',
    t.straight,
    `${t.id}: a tilted note ${t.straight ? 'sits straight' : 'keeps its tilt'} (${seen.rotate})`,
  );
  assert.notStrictEqual(seen.stampRotate, 'none', `${t.id}: a stamp keeps the tilt it was given (${seen.stampRotate})`);
  assert.deepStrictEqual(seen.size, plain.size, `${t.id}: the outline doesn't change the card's size`);
  assert.deepStrictEqual(seen.words, plain.words, `${t.id}: or where its words sit`);
}
const turnOf = (page: Page, id: string) =>
  page.evaluate(sel => {
    const card = document.querySelector<HTMLElement>(sel);
    return card ? getComputedStyle(card).rotate : '';
  }, `#cards [data-id="${id}"]`);
const straight = (rotate: string) => rotate === 'none' || rotate === '0deg';

// the switch off, in Default and in Clear: a note sits straight and a stamp keeps its tilt
for (const id of ['default-light', 'clear-light']) {
  const t = THEMES.find(x => x.id === id);
  assert(t, `${id} is a theme`);
  const app = await launch({ boards: [board], open: 'b', settings: { ...look(t), tilt: false, tiltClear: false } });
  try {
    assert(straight(await turnOf(app.page, 'n')), `${id}, switch off: a tilted note sits straight`);
    assert.strictEqual(await turnOf(app.page, 's'), '12deg', `${id}, switch off: a stamp keeps its tilt`);
  } finally {
    await app.close();
  }
}

// turning the switch on in Clear tilts the note
{
  const t = THEMES.find(x => x.id === 'clear-light');
  assert(t, 'Clear is a theme');
  const app = await launch({ boards: [board], open: 'b', settings: look(t) });
  try {
    assert(straight(await turnOf(app.page, 'n')), 'Clear starts with a tilted note straight');
    await app.page.click('#gearBtn');
    await app.page.click('#setTabs [data-tab="board"]');
    await app.page.click('#tiltSwitch');
    await still(app.page);
    assert.strictEqual(
      await turnOf(app.page, 'n'),
      '6deg',
      'with the switch on, Clear shows the tilt a note was given',
    );
    assert.strictEqual(await turnOf(app.page, 's'), '12deg', 'and the stamp is as it was');
  } finally {
    await app.close();
  }
}
console.log('CARD EXTRAS OK');
