// Board 3 of the demo project, Colours: the board palette and Colour cards. Three stages, left to right. Pull: the bog
// picture, the colours taken from it as Colour cards, and two of them given to shapes and a wire. Meaning: a key of one card
// colour for each person of the booking flow, and the same colours on a small copy of its main path. Check: two notes that
// break the key. The palette is saved on the board too, so the colour picker offers the bog's colours first.
import type { Card, StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Lay, row, stored } from '../lay.ts';
import { aside, note, PADS, picture, stage } from './kit.ts';
import { BOG, colourOf, hexOf, PEOPLE, type Person } from './palette.ts';

const GAP = 90;

const pull = (l: Lay, x: number, y: number) => {
  const bog = picture(l, 'bog-dusk', { x, y, w: 440, h: 291, r: 0 });
  const swatches = BOG.map(c => l.card('colour', { hex: c.hex, name: c.name, r: 0 }));
  row(swatches.slice(0, 4), x + 470, y, 16);
  row(swatches.slice(4), x + 470, y + 166, 16);
  const below = y + 330,
    berry = l.card('shape', {
      x,
      y: below,
      w: 150,
      h: 150,
      r: 0,
      shape: 'circle',
      fill: hexOf('Ripe berry'),
      text: 'Ripe berry',
    }),
    moss = l.card('shape', {
      x: x + 290,
      y: below,
      w: 150,
      h: 150,
      r: 0,
      shape: 'rect',
      radius: 24,
      fill: hexOf('Bog moss'),
      text: 'Bog moss',
    });
  l.wires.push({ id: 'colours-w1', a: berry.id, b: moss.id, color: hexOf('Peat'), w: 4 });
  return stage(
    l,
    'Pull',
    [bog, ...swatches, berry, moss],
    'Where do the colours come from? Take them from a picture of the real place, so they belong to it.',
    'Select the picture and press Pull colours. Then select a shape or a wire and give it one of the bog’s colours from the selection bar.',
  );
};

// the booking flow's main path, each step in the colour of who does it
const MAIN: [step: string, who: Person][] = [
  ['Start', 'Walker'],
  ['Check spaces', 'Booking site'],
  ['Accept the walk', 'Guide'],
  ['Pay the deposit', 'Walker'],
  ['Confirm', 'Booking site'],
  ['Weather call', 'Guide'],
];

const mean = (l: Lay, x: number, y: number) => {
  const key = PEOPLE.map(p => note(l, { w: 200, h: 84, title: p.name, body: p.called, color: p.color }));
  column(key, x, y, 16);
  const path = MAIN.map(([title, who]) => note(l, { w: 170, title, body: who, color: colourOf(who) }));
  const right = x + 260;
  column(path.slice(0, 3), right, y + 20, 40);
  column(path.slice(3), right + 230, y + 20, 40);
  path.slice(1).forEach((to, i) => {
    const from = path[i];
    if (from) l.wires.push({ id: `colours-w${i + 2}`, a: from.id, b: to.id, arrow: true });
  });
  const said = aside(
    l,
    'The same five colours are the lanes of the Booking flow, top to bottom, so the key and the chart agree.',
    { x: right, y: y + 20 + 3 * 110 + 20, w: 400 },
  );
  return stage(
    l,
    'Meaning',
    [...key, ...path, said],
    'Does each colour mean one thing everywhere? Give each person, or each state, one colour, and keep to it on every board.',
  );
};

const check = (l: Lay, x: number, y: number) => {
  const wrong: Card[] = [
    note(l, {
      w: 240,
      title: 'Refund',
      body: 'In Cloudberry, the Booking site’s colour. The Office gives refunds.',
      color: colourOf('Booking site'),
    }),
    note(l, {
      w: 240,
      title: 'Book the cabin dinner',
      body: 'In Moss, the Guide’s colour, because it looked nice. The Cabin cook books dinners.',
      color: colourOf('Guide'),
    }),
  ];
  column(wrong, x, y);
  return stage(
    l,
    'Check',
    wrong,
    'Could someone read this board with the key covered? A colour that means two things means nothing.',
    'Give each of these notes its person’s colour from the key.',
  );
};

export function colours(): StoredBoard {
  const l = board('colours');
  l.card('bigTitle', { x: 0, y: 0, w: 146, text: 'Colours' });
  const intro = aside(
    l,
    'Colour carries meaning only when it means the same thing everywhere. This board takes its colours from the bog, gives each person of the booking flow one colour, then checks that the colours keep to it.',
    { x: 0, y: 80, w: 520 },
  );
  let x = 0;
  const top = intro.y + intro.h + 70;
  for (const make of [pull, mean, check]) {
    const section = make(l, x + PADS.side, top + PADS.top);
    x = section.x + section.w + GAP;
  }
  return { ...stored(l, 'colours', 'Colours', 'mint'), palette: BOG.map(c => ({ ...c })) };
}
