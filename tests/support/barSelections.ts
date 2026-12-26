// The board and the selections that the selection bar's tests walk through: every kind of card alone, the common mixed
// selections and a few extra cards that change what the bar offers. A wire is selected apart, by `selectWire('l1')`, or `'l2'` for one with more to offer.
import assert from 'node:assert';
import { everyOfflineCard } from '../fixtures/boards.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
export const board = everyOfflineCard();
board.cards.push(
  at('video', 'video', 0, 1100, 360, 246, {}),
  at('spotify', 'spotify', 400, 1100, 300, 152, { title: 'A song' }),
  at('weblink', 'link', 760, 1100, 260, 210, { url: 'https://example.com', title: 'Example' }),
  at('rect', 'shape', 1060, 1100, 160, 160, { shape: 'rect', text: 'Rect' }),
  at('line', 'shape', 1260, 1100, 200, 40, { shape: 'line' }),
  at('pictured', 'box', 1500, 1100, 160, 100, { src: 'stamps/myra-happy.png' }),
  at('plainbox', 'box', 1700, 1100, 160, 100, {}),
  at('openpath', 'path', 1900, 1100, 200, 120, {
    pts: [
      { x: 0, y: 0 },
      { x: 200, y: 40 },
      { x: 80, y: 120 },
    ],
    ow: 200,
    oh: 120,
  }),
  at('dated', 'note', 0, 1400, 220, 140, { name: '', text: 'Due soon', due: '2030-01-02T09:30' }),
  at('ga', 'note', 300, 1400, 220, 140, { name: '', text: 'Grouped a', group: 'g1' }),
  at('gb', 'note', 560, 1400, 220, 140, { name: '', text: 'Grouped b', group: 'g1' }),
  // a piece on a screen, which is offered Pieces and Align ▾
  at('onscreen', 'box', 1340, 0, 120, 60, { onFrame: 'frame' }),
  at('stroked', 'bigTitle', 820, 1400, 320, 50, { text: 'Outlined', stroke: '#27272a', sw: 2 }),
);
// a wire with a pinned end, a weight and a colour of its own, which is offered Auto ends and Reset
assert.ok(Array.isArray(board.links), 'the board has its wires');
board.links.push({ id: 'l2', a: 'dated', b: 'stroked', arrow: true, pa: { u: 1, v: 0.5 }, w: 4, color: '#4f8fc9' });

export const SINGLES = board.cards.map(c => c.id).filter(id => id !== 'ga' && id !== 'gb');
export const MIXED: Record<string, string[]> = {
  'note+todo': ['note', 'todo'],
  'note+title': ['note', 'title'],
  'note+todo+swatch': ['note', 'todo', 'swatch'],
  'note+image': ['note', 'image'],
  'note+coll': ['note', 'coll'],
  'note+section': ['note', 'section'],
  'three notes': ['note', 'myranote', 'dated'],
  'title+text': ['title', 'text'],
  'box+frame': ['plainbox', 'frame'],
  'box+pictured box': ['plainbox', 'pictured'],
  'frame+image': ['frame', 'image'],
  'rect+line': ['rect', 'line'],
  'rect+circle': ['rect', 'shape'],
  'path+open path': ['path', 'openpath'],
  'title+icon': ['title', 'icon'],
  'title+shape': ['title', 'shape'],
  'link+vnote': ['link', 'vnote'],
  grouped: ['ga', 'gb'],
  everything: board.cards.map(c => c.id),
};
