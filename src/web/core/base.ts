import { PASTELS } from '../settings/cardFills.ts';
import { session } from './state.ts';

export const COLORS: Record<string, string> = { ...PASTELS };
export const colorHex = (name = 'pink') => COLORS[name] ?? COLORS.pink ?? '';
export const COLOR_NAMES = Object.keys(COLORS);

const COLOR_LABEL: Record<string, string> = {
  white: 'Snow',
  pink: 'Lingonberry',
  butter: 'Cloudberry',
  mint: 'Moss',
  lilac: 'Heather',
  sky: 'Fjord',
  peach: 'Birch',
  gray: 'Stone',
  ink: 'Ink',
  coral: 'Rowan',
};

export const colorLabel = (n: string) => COLOR_LABEL[n] || n.charAt(0).toUpperCase() + n.slice(1);

export const uid = () => Math.random().toString(36).slice(2, 10);

export const tilt = () => +(Math.random() * 4 - 2).toFixed(1);

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// search: the words in a query, and whether a text has all of them (the palette, templates, icons and Find all use these)
export const queryWords = (q: unknown) =>
  String(q || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

export const hasAll = (words: string[], text: string) => words.every(w => text.includes(w));

/** Where Find stops: a card, or a wire, which it finds by its words and which sits where they are drawn. */
export type FindHit = { id: string; wire: boolean; at: { x: number; y: number; w: number; h: number } };
type FindState = { on: boolean; hits: FindHit[]; i: number; set: Set<string> | null; cur: string | null };
export const find: FindState = { on: false, hits: [], i: 0, set: null, cur: null };
export function init4() {
  session.view = { x: 0, y: 0, z: 1 };
  session.sel = new Set();
  session.editing = null;
  session.space = false;
  session.focusSet = null;
}

// Cards and boards are plain JSON (it's their file format), so a JSON round trip copies them exactly.
export const copyOf = <T>(x: T): T => JSON.parse(JSON.stringify(x));
