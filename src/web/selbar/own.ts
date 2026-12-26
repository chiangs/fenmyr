import { isTagged, partName, partWord, typesWith } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { openCanvas } from '../cards/canvas.ts';
import { endCrop, startCrop } from '../cards/crop.ts';
import { offerFill, spotsIn } from '../cards/imageFill.ts';
import { $ } from '../core/dom.ts';
import { byId, session } from '../core/state.ts';
import { openDoc } from '../docs/editor.ts';
import { editLabel } from '../edit/text.ts';
import { hasDue, setDue } from '../features/due.ts';
import { tagEditor } from '../features/tags.ts';
import { openColor } from '../ui/colorPicker.ts';
import { closestTo, esc } from '../ui/dom.ts';
import { flipVaultNote, openVaultNote } from '../vault/notes.ts';
import { btn, caret, closeSbPops, G, ICON, pop, redraw } from './barKit.ts';
import { group, onBar, one, only } from './group.ts';

// wireframe pieces hide their label (`.card.wf .card-label`), so they are offered none either
const NO_LABEL = [...typesWith('noLabel'), ...typesWith('wireframe')];

// the Colour card's own switches: its colour, its name and its hex
export const colourCard = group({
  on: ctx => only(ctx, 'colour'),
  html: one => {
    const nameTip = `${one.hideName ? 'Show' : 'Hide'} the ${partWord('colour', 'name')}`,
      hexTip = `${one.hideHex ? 'Show' : 'Hide'} the ${partWord('colour', 'hex')}`;
    return G(
      'colourCard',
      btn('pick', 'color', 'Change the colour') +
        btn('hidename', 'name', nameTip, !one.hideName) +
        btn('hidehex', 'hex', hexTip, !one.hideHex),
    );
  },
  init: () =>
    onBar('sb', (a, cs) => {
      const [one] = cs;
      if (one.type !== 'colour') return;
      if (a === 'hidename') {
        one.hideName = !one.hideName;
        redraw(cs);
      }
      if (a === 'hidehex') {
        one.hideHex = !one.hideHex;
        redraw(cs);
      }
      if (a === 'pick') openColor(one);
    }),
});

// a box with an image spot stands in for a picture until one fills it
export const imageSpot = group({
  on: ctx => {
    const box = only(ctx, 'box');
    return box?.img && !box.src ? box : null;
  },
  html: () =>
    G('imageSpot', `<button class="sb-txt" data-fill="1" data-tip="Fill this image spot">Fill image ✦</button>`),
  init: () => onBar('fill', (_, cs) => offerFill(spotsIn(cs))),
});

// what the label's button says, on a picture as on every other card. A note on a process prototype's board says what its
// label is for, since a build reads it as who does the step.
const labelTip = (one: Card) => {
  const label = partWord(one.type, 'label');
  if (one.label) return `Remove the ${label}`;
  const process = session.board.kind === 'prototype' && session.board.proto.kind === 'process';
  return process && one.type === 'note' ? `Add a ${label}: who does this step` : `Add a ${label}`;
};

export const crop = group({
  on: ctx => only(ctx, 'image'),
  html: () => G('crop', btn('crop', 'crop', 'Crop')),
  init: () =>
    onBar('sb', (a, [one]) => {
      if (a === 'crop' && one.type === 'image') startCrop(one);
    }),
});

// a picture is offered its label as every other card is, though its type says noLabel
export const label = group({
  on: ctx => {
    const c = one(ctx);
    return c && (c.type === 'image' || !NO_LABEL.includes(c.type)) ? c : null;
  },
  html: one => G('label', btn('label', 'tag', labelTip(one), !!one.label)),
  init: () =>
    onBar('sb', (a, cs) => {
      const [one] = cs;
      if (a !== 'label') return;
      if (one.label) {
        delete one.label;
        redraw(cs);
      } else editLabel(one);
    }),
});

export const tags = group({
  on: ctx => {
    const c = one(ctx);
    return c && isTagged(c.type) ? c : null;
  },
  html: one => {
    const n = (one.tags || []).length,
      count = n ? `<b>${n}</b>` : '',
      icon = ICON.tags ?? '',
      editor = tagEditor(one),
      tagsName = partName(one.type, 'tags'),
      CARET = caret();
    return G(
      'tags',
      pop('tags', `${icon}${count}${CARET}`, `<div class="sb-tags" data-for="${one.id}">${editor}</div>`, tagsName),
    );
  },
});

// pick a date (and a time if it matters), or one of the quick days
function initDue() {
  const fields = (box: Element | null) => {
      const d = box?.querySelector('[data-due-d]'),
        t = box?.querySelector('[data-due-t]');
      return d instanceof HTMLInputElement && t instanceof HTMLInputElement ? { d, t } : null;
    },
    dueSet = (box: HTMLElement | null) => {
      const c = byId(box?.dataset.for ?? ''),
        f = fields(box);
      if (c && f) setDue(c, f.d.value ? f.d.value + (f.t.value ? `T${f.t.value}` : '') : '');
    };
  $('selbar').addEventListener('change', e => {
    if (closestTo(e.target, '[data-due-d], [data-due-t]')) dueSet(closestTo(e.target, '.sb-due', HTMLElement));
  });
  $('selbar').addEventListener('keydown', e => {
    if (!closestTo(e.target, '[data-due-d], [data-due-t]')) return;
    e.stopPropagation();
    if (e.key === 'Enter') closeSbPops();
  });
  $('selbar').addEventListener('click', e => {
    const b = closestTo(e.target, '[data-due-q], [data-due-clear]');
    if (!b) return;
    e.stopPropagation();
    const box = closestTo(b, '.sb-due', HTMLElement),
      f = fields(box);
    if (!f) return;
    if (b.matches('[data-due-clear]')) f.d.value = f.t.value = '';
    else {
      const d = new Date();
      d.setDate(d.getDate() + +(b.dataset.dueQ ?? 0));
      f.d.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    dueSet(box);
  });
}

export const due = group({
  on: ctx => {
    const c = one(ctx);
    return c && hasDue(c) ? c : null;
  },
  html: one => {
    const cal = Icon('calendar'),
      set = one.due ? '<b>•</b>' : '',
      day = esc((one.due || '').slice(0, 10)),
      time = esc((one.due || '').slice(11)),
      dueName = partName(one.type, 'due'),
      CARET = caret();
    return G(
      'due',
      pop(
        'due',
        `${cal}${set}${CARET}`,
        `<div class="sb-due" data-for="${one.id}"><div class="sd-row"><label><span>Date</span><input type="date" data-due-d value="${day}"></label><label><span>Time</span><input type="time" data-due-t value="${time}"></label></div><div class="sd-chips"><button data-due-q="0">Today</button><button data-due-q="1">Tomorrow</button><button data-due-q="7">Next week</button><button data-due-clear>Clear</button></div></div>`,
        dueName,
      ),
    );
  },
  init: initDue,
});

export const doc = group({
  on: ctx => only(ctx, 'doc'),
  html: () => G('doc', btn('open', 'open', 'Open the doc')),
  init: () =>
    onBar('sb', (a, [one]) => {
      if (a === 'open' && one.type === 'doc') openDoc(one);
    }),
});

export const vaultNote = group({
  on: ctx => only(ctx, 'vaultNote'),
  html: () => G('vaultNote', btn('vnopen', 'open', 'Open in Obsidian') + btn('vnflip', 'flip', 'Flip the card')),
  init: () =>
    onBar('sb', (a, [one]) => {
      if (a === 'vnflip' && one.type === 'vaultNote') flipVaultNote(one);
      if (a === 'vnopen' && one.type === 'vaultNote') openVaultNote(one);
    }),
});

export const canvas = group({
  on: ctx => only(ctx, 'canvas'),
  html: () => G('canvas', btn('open', 'open', 'Open this canvas')),
  init: () =>
    onBar('sb', (a, [one]) => {
      if (a === 'open' && one.type === 'canvas') void openCanvas(one);
    }),
});

// a new address takes the card back to the box you type one into
export const link = group({
  on: ctx => {
    const c = only(ctx, 'link');
    return c?.url ? c : null;
  },
  html: () => G('link', btn('visit', 'open', 'Open the link') + btn('relink', 'link', 'Change the link')),
  init: () =>
    onBar('sb', (a, cs) => {
      const [one] = cs;
      if (one.type !== 'link') return;
      if (a === 'visit' && one.url) Fenmyr.openURL(one.url);
      if (a === 'relink') {
        one.draft = one.url;
        one.url = '';
        one.image = '';
        one.h = 52;
        redraw(cs);
      }
    }),
});

export const spotify = group({
  on: ctx => only(ctx, 'spotify'),
  html: () => G('spotify', btn('visit', 'open', 'Open in Spotify')),
  init: () =>
    onBar('sb', (a, [one]) => {
      if (a === 'visit' && one.type === 'spotify' && one.url) Fenmyr.openURL(one.url);
    }),
});

const CROP_BAR = `<button class="sb-txt" data-crop="cancel">Cancel</button><button class="sb-txt" data-crop="reset">Reset</button><button class="sb-txt on" data-crop="done">Done</button>`;

// the crop bar stands apart from the table: it has no ··· or Delete and its buttons sit on the bar itself
export const cropBar = group({
  on: ctx => (ctx.kind === 'selection' && ctx.crop ? ctx.cards : null),
  html: () => CROP_BAR,
  init: () =>
    onBar('crop', how => {
      if (how === 'cancel' || how === 'reset' || how === 'done') endCrop(how);
    }),
});
