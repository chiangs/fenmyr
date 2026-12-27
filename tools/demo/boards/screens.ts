// Phone wireframe screens for the demo's screen brief, made from the app's own pieces (src/web/wireframe/pieces.ts) and
// stacked as buildScreen in src/web/wireframe/screen.ts stacks them: the nav bar under the status bar, list rows the full
// width, everything else 24 in from the sides with 16 between. Each piece's cards are grouped and sit on the screen.
import type { Card } from '../../../src/shared/model.ts';
import { type Opts, type PieceItem, T } from '../../../src/web/wireframe/pieceKit.ts';
import { PIECES } from '../../../src/web/wireframe/pieces.ts';
import type { Lay } from '../lay.ts';
import { PARTS } from './screenParts.ts';

// an iPhone, as DEVICES in src/web/wireframe/wireframes.ts has it: width, height, corner
const PHONE = { w: 393, h: 852, radius: 44 };
const STATUS = 44,
  NAV = 56,
  SIDE = 24,
  GAP = 16,
  FIRST = 20;

/** A piece of a screen by its name in the picker, with its options; `Text` is a line of words. */
export type Item = Opts & { piece: string };

const made = (it: Item, w: number): PieceItem[] => {
  if (it.piece === 'Text')
    return [
      T(0, 0, w, String(it.text ?? ''), {
        size: Number(it.size ?? 15),
        weight: Number(it.weight ?? 500),
        color: '#3f3f46',
      }),
    ];
  const part = PARTS[it.piece];
  if (part) return part(w, it);
  const piece = PIECES[it.piece];
  if (!piece) throw new Error(`no piece called ${it.piece}`);
  return piece.make(w, it);
};

/** A phone screen named `name` at x, y, with its pieces top to bottom. Returns the screen, then the cards on it. */
export function screen(l: Lay, name: string, x: number, y: number, items: Item[]): Card[] {
  const frame = l.card('screen', { x, y, ...PHONE, r: 0, name, device: 'iPhone', fill: '#ffffff' });
  const cards: Card[] = [frame];
  let groups = 0;
  const put = (list: PieceItem[], ox: number, oy: number) => {
    const group = list.length > 1 ? `${frame.id}-g${++groups}` : undefined;
    for (const { type, ...it } of list)
      cards.push(
        l.card(type, { ...it, x: ox + it.x, y: oy + it.y, r: 0, onFrame: frame.id, ...(group ? { group } : {}) }),
      );
  };
  let top = y + STATUS;
  const nav = items.find(it => it.piece === 'Nav bar');
  if (nav) {
    put(made(nav, PHONE.w), x, top);
    top += NAV;
  }
  let at = top + FIRST;
  for (const it of items.filter(i => i !== nav)) {
    const full = it.piece === 'List row',
      w = full ? PHONE.w : Number(it.w ?? PHONE.w - SIDE * 2),
      rows = Array.isArray(it.rows) ? it.rows : [it];
    for (const one of rows) {
      const list = made({ ...it, ...(typeof one === 'object' && one ? one : {}) }, w);
      put(list, full ? x : x + SIDE, at);
      at += Math.max(0, ...list.map(p => p.y + p.h)) + (full ? 0 : GAP);
    }
  }
  if (at > y + frame.h - 12) frame.h = at - y + 24;
  return cards;
}
