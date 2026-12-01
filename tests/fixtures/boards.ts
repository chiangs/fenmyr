// These boards are in format 1 on purpose, with a note's name and its words as text, a checklist's, doc's and canvas's
// text, a colour's label, a section's and a collection's text, an icon's glyph as its name, a card's pill as tagText, and
// no `v`: opening one upgrades it, and `npm run visual` opens the same board in the base build, which may not read the
// newer names. A board that must show a rename is made in the test that is about it.
import { PIECES } from '../../src/web/wireframe/pieces.ts';
import type { Board } from '../support/launch.ts';

type Card = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  color: string;
  [key: string]: unknown;
};
type FixtureBoard = Board & { cards: Card[] };
const at = (
  id: string,
  type: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Record<string, unknown> = {},
): Card => ({ id, type, x, y, w, h, r: 0, color: 'white', ...more });

export function everyOfflineCard(): FixtureBoard {
  const cards: Card[] = [
    at('title', 'title', 0, -120, 320, 50, { text: 'Every card' }),
    at('note', 'note', 0, 0, 220, 140, {
      name: 'A note',
      text: 'Plain words on a note',
      color: 'butter',
      tags: ['idea', 'bog'],
    }),
    at('myranote', 'note', 260, 0, 260, 170, {
      name: 'Myra says',
      text: 'A note Myra wrote',
      myra: true,
      color: 'mint',
    }),
    at('todo', 'todo', 560, 0, 240, 180, {
      text: 'Checklist',
      items: [
        { t: 'done thing', done: true },
        { t: 'next thing', done: false },
      ],
    }),
    at('swatch', 'swatch', 840, 0, 120, 150, { hex: '#e88a24', label: 'Cloudberry' }),
    at('text', 'text', 0, 200, 220, 24, { text: 'Loose text' }),
    at('doc', 'doc', 260, 200, 240, 52, {
      text: 'A doc',
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Doc body' }] }] },
    }),
    at('canvas', 'canvas', 540, 200, 260, 180, { text: 'A canvas' }),
    at('shape', 'shape', 840, 200, 160, 160, { shape: 'circle', fill: 'blue', text: 'Shape' }),
    at('stamp', 'stamp', 0, 260, 56, 56, { emoji: '⭐' }),
    at('icon', 'icon', 80, 270, 28, 28, { name: 'star' }),
    at('font', 'font', 0, 420, 300, 210, { font: 'Figtree' }),
    at('image', 'image', 340, 420, 260, 220, { src: 'stamps/myra-happy.png' }),
    at('link', 'link', 640, 420, 260, 210, {}),
    at('audio', 'audio', 940, 420, 290, 150, {
      title: 'Voice memo',
      dur: 12,
      text: 'What the memo said',
      wave: Array.from({ length: 40 }, (_, i) => ((i * 7) % 10) / 10),
    }),
    at('vnote', 'vnote', 0, 700, 300, 270, {
      title: 'Vault note',
      excerpt: 'An excerpt from the vault',
      tags: ['vault'],
      props: [['status', 'draft']],
    }),
    at('path', 'path', 340, 700, 200, 120, {
      pts: [
        { x: 0, y: 0 },
        { x: 200, y: 40 },
        { x: 80, y: 120 },
      ],
      closed: true,
      fill: '#9cc7ea',
      stroke: '#2b2e4f',
      sw: 2,
      ow: 200,
      oh: 120,
    }),
    at('ink', 'ink', 580, 700, 200, 80, {
      pts: [
        [0, 40],
        [50, 0],
        [100, 60],
        [150, 10],
        [200, 40],
      ],
      pen: 'marker',
      size: 2,
      ink: 'ink',
      ow: 200,
      oh: 80,
    }),
    at('coll', 'coll', 820, 700, 288, 200, { text: 'A collection', kids: [] }),
    at('kanban', 'coll', 1140, 700, 420, 260, { text: 'A kanban', kanban: true, kids: [] }),
    at('frame', 'frame', 1300, -120, 393, 852, { name: 'Screen' }),
    at('section', 'section', 1760, -120, 400, 300, { text: 'Section' }),
    at('box', 'box', 1340, 0, 160, 100, { img: 'Hero picture' }),
  ];
  const tray = [
    at('t1', 'note', 0, 0, 220, 140, { text: 'an unsorted idea' }),
    at('t2', 'note', 0, 0, 220, 140, { text: 'another one' }),
  ];
  const links = [{ id: 'l1', a: 'note', b: 'myranote', arrow: true }];
  return {
    id: 'every',
    name: 'Every card',
    color: 'mint',
    cards,
    links,
    tray,
    view: { x: 160, y: 140, z: 1 },
    palette: [{ hex: '#e88a24', name: 'Cloudberry' }],
  };
}

function bmp(w: number, h: number, seed: number): string {
  const row = Math.ceil((w * 3) / 4) * 4,
    size = 54 + row * h,
    b = Buffer.alloc(size);
  b.write('BM', 0);
  b.writeUInt32LE(size, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18);
  b.writeInt32LE(h, 22);
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  b.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = 54 + y * row + x * 3;
      b[o] = (x * seed) & 255;
      b[o + 1] = (y * 3) & 255;
      b[o + 2] = (x + y + seed) & 255;
    }
  return `data:image/bmp;base64,${b.toString('base64')}`;
}

const KINDS = ['note', 'note', 'note', 'todo', 'title', 'swatch', 'shape', 'text'] as const;

// Highlighters are drawing cards that blend with what is under them, so a board with some costs more to draw than one
// without. Each is a wavy stroke two cards long, laid across the grid of cards.
const HI_INKS = ['butter', 'mint', 'sky'] as const;
const HI_STROKE = Array.from({ length: 24 }, (_, j) => [10 + j * 20, 30 + Math.sin(j / 3) * 12, j * 40]);

export function bigBoard(n = 500, pictures = 10, highlighters = 0): FixtureBoard {
  const cards: Card[] = [];
  for (let i = 0; i < n; i++) {
    const type = KINDS[i % KINDS.length] ?? 'note',
      x = (i % 25) * 260,
      y = Math.floor(i / 25) * 220,
      id = `c${i}`;
    const more: Record<string, unknown> =
      type === 'note'
        ? {
            name: `Note ${i}`,
            text: `Idea number ${i}, written out in a sentence or two so the note has some text.`,
            color: ['butter', 'mint', 'sky', 'white'][i % 4],
            ...(i % KINDS.length === 0
              ? {
                  text: `Idea number **${i}**, written out:\n- a *first* point\n- a second one\n  - with a detail`,
                  rich: true,
                }
              : {}),
          }
        : type === 'todo'
          ? {
              text: `List ${i}`,
              items: [
                { t: 'one', done: true },
                { t: 'two', done: false },
                { t: 'three', done: false },
              ],
            }
          : type === 'title'
            ? { text: `Heading ${i}` }
            : type === 'swatch'
              ? { hex: '#4a4f7a' }
              : type === 'shape'
                ? { shape: 'rect', fill: 'blue', text: '' }
                : { text: `Loose text ${i}` };
    const size: [number, number] =
      type === 'title'
        ? [320, 50]
        : type === 'swatch'
          ? [120, 150]
          : type === 'shape'
            ? [160, 160]
            : type === 'text'
              ? [220, 24]
              : [220, 140];
    cards.push(at(id, type, x, y, size[0], size[1], more));
  }
  for (let i = 0; i < pictures; i++)
    cards.push(at(`p${i}`, 'image', i * 300, -400, 260, 220, { src: bmp(320, 320, i + 1) }));
  // (i * 7) % 22 and (i * 11) % 18 repeat every 198 strokes, so no two of up to that many start in the same place
  for (let i = 0; i < highlighters; i++)
    cards.push(
      at(`h${i}`, 'drawing', ((i * 7) % 22) * 260 + 60, ((i * 11) % 18) * 220 + 40, 480, 60, {
        pen: 'hi',
        size: 'm',
        ink: HI_INKS[i % HI_INKS.length],
        ow: 480,
        oh: 60,
        pts: HI_STROKE,
      }),
    );
  return {
    id: 'big',
    name: 'Big board',
    color: 'sky',
    cards,
    links: [],
    tray: [],
    view: { x: 160, y: 140, z: 0.4 },
    palette: [],
  };
}

export function richNotes(): FixtureBoard {
  const rich = (id: string, x: number, y: number, h: number, text: string, more: Record<string, unknown> = {}) =>
    at(id, 'note', x, y, 240, h, { text, rich: true, color: 'butter', ...more });
  const cards: Card[] = [
    rich(
      'rn-list',
      0,
      0,
      270,
      'Shopping **list**\n- milk *semi* skimmed\n  - organic\n    - local\n- eggs ~~six~~ <u>twelve</u>\n\n3. third\n4. fourth\n  1. sub one\n  2. sub two',
      { name: 'Errands' },
    ),
    rich('rn-bold', 280, 0, 110, 'Card bold\n- **word bold** plain', { bold: true, tagText: 'Pinned' }),
    rich('rn-nobold', 280, 140, 110, 'Card not bold\n- **word bold** plain', { bold: false }),
    rich('rn-lines', 560, 0, 110, 'Card struck\n- <u>underlined</u> *italic*', { strike: true, italic: true }),
    rich('rn-empty', 560, 140, 110, ''),
    rich('rn-centre', 0, 290, 140, 'Centred\n- a long item that wraps onto a second line\n- short', {
      align: 'center',
    }),
    rich('rn-right', 280, 290, 140, 'Right\n1. one\n2. two\n  - **both**', { align: 'right', tcase: 'upper' }),
    rich('rn-big', 560, 290, 140, 'Larger\n- one [link](https://example.org)\n  - two', { fs: 'l' }),
    at('rn-coll', 'coll', 840, 0, 288, 200, { text: 'Inside a collection', kids: ['rn-in1', 'rn-in2'] }),
    rich('rn-in1', 0, 0, 100, 'First\n- a\n- b\n  - c'),
    rich('rn-in2', 0, 0, 100, '**Second**\n1. wraps onto a second line in the column'),
  ];
  return { id: 'rich', name: 'Rich notes', color: 'mint', cards, links: [], tray: [], view: { x: 160, y: 140, z: 1 } };
}

// A board for Myra's replies: a kanban and a plain collection with cards in them, linked notes, a list, a doc, a
// picture, a swatch, and Unsorted with two tied pairs and a loose card.
export function replyBoard(id = 'reply', name = 'Replies'): FixtureBoard {
  const note = (nid: string, x: number, y: number, text: string, more: Record<string, unknown> = {}) =>
    at(nid, 'note', x, y, 220, 140, { text, ...more });
  const cards: Card[] = [
    at('kb', 'coll', 0, 0, 836, 300, {
      text: 'Backlog',
      color: 'sky',
      kanban: true,
      cols: 3,
      colNames: ['To do', 'Doing', 'Done'],
      colLimit: [0, 0, 0],
      colOf: { k1: 0, k2: 0 },
      kids: ['k1', 'k2'],
    }),
    note('k1', 0, 0, 'Write the brief'),
    note('k2', 0, 0, 'Book the room'),
    at('ideas', 'coll', 900, 0, 288, 200, { text: 'Ideas', color: 'mint', cols: 1, kids: ['i1'] }),
    note('i1', 0, 0, 'A picnic'),
    note('n1', 0, 500, 'First note'),
    note('n2', 260, 500, 'Second note'),
    note('n3', 520, 500, 'Third note'),
    note('n4', 780, 500, 'Fourth note', { tags: ['idea'] }),
    at('t1', 'todo', 0, 700, 240, 180, {
      text: 'Errands',
      items: [
        { t: 'milk', done: true },
        { t: 'bread', done: false },
      ],
    }),
    at('d1', 'doc', 300, 700, 240, 52, { text: 'Plan', body: '# Plan\n\nFirst draft' }),
    at('p1', 'image', 600, 700, 240, 200, { src: 'stamps/myra-happy.png' }),
    at('s1', 'swatch', 900, 700, 120, 150, { hex: '#e88a24', label: 'Cloudberry' }),
  ];
  const tray = [
    note('u1', 0, 0, 'Tied one', { tie: 'u1' }),
    note('u2', 240, 0, 'Tied two', { tie: 'u1' }),
    note('u3', 0, 0, 'Loose idea'),
    note('u4', 0, 0, 'Tied three', { tie: 'u4' }),
    note('u5', 240, 0, 'Tied four', { tie: 'u4' }),
  ];
  return {
    id,
    name,
    color: 'butter',
    cards,
    links: [
      { id: 'L1', a: 'n1', b: 'n2' },
      { id: 'L2', a: 'n3', b: 'n4', arrow: true },
    ],
    tray,
    trayLinks: [
      { id: 'TL1', a: 'u1', b: 'u2' },
      { id: 'TL2', a: 'u4', b: 'u5' },
    ],
    tags: ['idea'],
    view: { x: 160, y: 140, z: 1 },
    palette: [],
  };
}

// A wireframe board: a filled-in phone sign-in screen, an empty phone screen, a desktop page with a header and a hero,
// and a font card. The pieces are made as the panel makes them, each a group on its screen.
export function wireframeBoard(): FixtureBoard {
  const screen = (id: string, x: number, device: string, w: number, h: number, radius: number, name: string) =>
    at(id, 'frame', x, 0, w, h, { device, radius, name, fill: '#ffffff' });
  const piece = (id: string, frame: Card, name: string, x: number, y: number, w: number, o = {}): Card[] =>
    (PIECES[name]?.make(w, o) ?? []).map(({ x: ix, y: iy, icon, ...it }, i) =>
      at(`${id}${i}`, it.type, frame.x + x + ix, frame.y + y + iy, it.w, it.h, {
        ...it,
        // a piece holds its icon as icon, and the format of this board holds it as name
        ...(icon === undefined ? {} : { name: icon }),
        group: id,
        onFrame: frame.id,
      }),
    );
  const signIn = screen('signin', 0, 'iPhone', 393, 852, 44, 'Sign in'),
    empty = screen('empty', 470, 'iPhone', 393, 852, 44, 'Screen'),
    desk = screen('desk', 940, 'Desktop', 1440, 1024, 10, 'Desktop');
  const cards: Card[] = [
    signIn,
    ...piece('nav', signIn, 'Nav bar', 0, 0, 393, { title: 'Sign in' }),
    ...piece('head', signIn, 'Heading', 24, 96, 345, { text: 'Welcome back', sub: '' }),
    ...piece('email', signIn, 'Input', 24, 170, 345, { label: 'Email', text: 'you@example.com' }),
    ...piece('pass', signIn, 'Input', 24, 260, 345, { label: 'Password', text: 'Password' }),
    ...piece('go', signIn, 'Button', 24, 360, 345, { text: 'Sign in' }),
    desk,
    ...piece('top', desk, 'Header', 0, 0, 1440),
    ...piece('hero', desk, 'Hero', 0, 90, 1440),
    empty,
    at('font', 'font', 0, 940, 300, 210, { font: 'Shantell Sans' }),
  ];
  return { id: 'wire', name: 'Wireframes', color: 'sky', cards, links: [], tray: [], view: { x: 300, y: 110, z: 0.3 } };
}

// One doc card with a page of text to select from, for the doc viewer's bars and menus to sit over
export function longDocBoard(): FixtureBoard {
  const sentence = (n: number) =>
    `Sentence ${n} of a long page, with enough plain words in it that the doc is full of text and a selection has something to hold.`;
  const paragraph = (n: number) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: [0, 1, 2, 3].map(i => sentence(n * 4 + i)).join(' ') }],
  });
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'A long doc' }] },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(paragraph),
    ],
  };
  return {
    id: 'longdoc',
    name: 'A long doc',
    cards: [at('doc', 'doc', 0, 0, 240, 52, { text: 'A long doc', doc })],
    links: [],
    tray: [],
  };
}
