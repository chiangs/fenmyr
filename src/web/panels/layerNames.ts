import type { CardType } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { CIC, host } from '../cards/shapes.ts';
import { calledAs } from '../richtext/render.ts';
import { pxSrc } from '../tools/stamps.ts';
import { esc } from '../ui/dom.ts';

export let LICON: Partial<Record<CardType | 'group', string>> = {};

export const lyText = (s: unknown) =>
  String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const SHAPE_N: Record<string, string> = {
  rect: 'Rectangle',
  circle: 'Circle',
  tri: 'Triangle',
  star: 'Star',
  heart: 'Heart',
  line: 'Line',
};
const PLAIN_NAMES: Partial<Record<CardType, string>> = {
  note: 'Note',
  text: 'Text',
  bigTitle: 'Title',
  checklist: 'Checklist',
};

// a shape, a voice memo and a font are listed by what they are, whatever words they hold
const BY_KIND = new Set<CardType>(['shape', 'voiceMemo', 'font']);

// what a card shows as in the list: what it is called by, else a name for what it is
function ownName(c: Card): string {
  const called = BY_KIND.has(c.type) ? '' : lyText(calledAs(c));
  if (called) return called;
  switch (c.type) {
    case 'screen':
      return 'Screen';
    case 'collection':
      return c.kanban ? 'Kanban' : 'Collection';
    case 'vaultNote':
      return 'Vault note';
    case 'checklist':
      return lyText(c.items?.[0]?.t);
    case 'image':
      return 'Image';
    case 'link':
      return c.url ? host(c.url) : 'Link';
    case 'doc':
      return 'Doc';
    case 'canvas':
      return 'Canvas';
    case 'colour':
      return (c.hex || '').toUpperCase();
    case 'shape':
      return SHAPE_N[c.shape || 'rect'] ?? '';
    case 'penShape':
      return c.closed ? 'Pen shape' : 'Pen line';
    case 'stamp':
      return 'Stamp';
    case 'icon':
      return 'Icon';
    case 'voiceMemo':
      return 'Voice memo';
    case 'video':
      return 'Video';
    case 'spotify':
      return 'Spotify';
    case 'drawing':
      return 'Drawing';
    case 'box':
      return c.img ? 'Image spot' : 'Box';
    case 'font':
      return c.font || 'Figtree';
    default:
      return '';
  }
}

export function layerName(c: Card) {
  if (c.type === 'section') return lyText(c.name) || 'Section';
  if (c.ln) return c.ln;
  return ownName(c) || PLAIN_NAMES[c.type] || c.type;
}

export function layerIcon(c: Card) {
  if (c.type === 'section') return LICON.section ?? '';
  if (c.type === 'stamp') {
    const s = c.src || pxSrc(c.emoji || '⭐'),
      src = esc(s),
      emoji = esc(c.emoji || '⭐');
    return s ? `<img src="${src}" alt="">` : `<span class="ly-emo">${emoji}</span>`;
  }
  if (c.type === 'colour') {
    const hex = esc(c.hex);
    return `<i class="ly-sw" style="background:${hex}"></i>`;
  }
  if (c.type === 'icon') return Icon(c.icon || 'star');
  return toolIcon(c.type) || LICON[c.type] || CIC[c.type] || LICON.box || '';
}

// the very same icon as the toolbar button you made it with, so a card looks the same in both places
// A tool keeps the id a person's saved toolbar order knows it by, so a kind of card whose own id is not its tool's looks its
// tool up here. The colour card draws its own chip, and the pen shape has no tool icon of its own: the Pen tool makes the
// line, and its layer shows the shape.
const TOOL_OF: Partial<Record<CardType, string>> = {
  drawing: '[data-add="draw"]',
  voiceMemo: '[data-add="audio"]',
  vaultNote: '[data-add="vnote"]',
  checklist: '[data-add="todo"]',
  bigTitle: '[data-add="title"]',
  collection: '[data-add="coll"]',
  screen: '[data-add="frame"]',
};
const toolIc: Record<string, string | null> = {};

function toolIcon(type: CardType) {
  if (type in toolIc) return toolIc[type];
  const svg = document.querySelector(`${TOOL_OF[type] || `.tools [data-add="${type}"]`} svg`);
  if (!svg) return (toolIc[type] = null);
  const k = svg.cloneNode(true);
  if (!(k instanceof Element)) return (toolIc[type] = null);
  k.removeAttribute('width');
  k.removeAttribute('height');
  return (toolIc[type] = k.outerHTML); // only the outer size: the shapes inside keep theirs
}

// the icons drawn once the icon set has loaded
export function initLayerIcons() {
  LICON = {
    penShape: Icon('path'),
    section: Icon('section'),
    note: Icon('note'),
    checklist: Icon('checklist'),
    bigTitle: Icon('title'),
    text: Icon('text'),
    image: Icon('image'),
    voiceMemo: Icon('mic'),
    drawing: Icon('draw'),
    screen: Icon('screen'),
    box: Icon('rectangle'),
    font: Icon('font'),
    collection: Icon('collection'),
    group: Icon('group'),
    shape: Icon('shapes'),
    icon: Icon('smiley'),
  };
}
