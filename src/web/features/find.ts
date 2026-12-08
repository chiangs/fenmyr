import type { Wire } from '../../shared/model.ts';
import { hold } from '../myra/status.ts';
import { elementById, textField } from '../ui/dom.ts';

const findField = () => elementById('fbQ', HTMLInputElement);

import { selectOnly, selectWire } from '../canvas/selection.ts';
import { wordsAt } from '../canvas/wireWords.ts';
import { type FindHit, find, hasAll, queryWords } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { byId, session } from '../core/state.ts';
import { setChatText } from '../myra/chatInput.ts';
import { myraOpen } from '../myra/chatWindow.ts';
import { glideTo } from '../myra/greet.ts';
import { reply } from '../myra/say.ts';
import { floatModeBar } from '../selbar/float.ts';
import { findText, findWireText } from './findText.ts';
import { applyDim } from './focus.ts';
import { cleanTag } from './tags.ts';

const readingOrder = (a: FindHit, b: FindHit) => Math.round(a.at.y / 90) - Math.round(b.at.y / 90) || a.at.x - b.at.x;

// a wire's place is the middle of it, where its words are drawn, and Find brings that part of the board into view
const wireHit = (l: Wire): FindHit[] => {
  const at = wordsAt(l);
  return at ? [{ id: l.id, wire: true, at: { x: at.x - 90, y: at.y - 14, w: 180, h: 28 } }] : [];
};

// "2 cards and 1 wire": what the hits are, for Myra to say
function foundWhat() {
  const wires = find.hits.filter(h => h.wire).length,
    cards = find.hits.length - wires,
    count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  return [cards && count(cards, 'card'), wires && count(wires, 'wire')].filter(Boolean).join(' and ');
}

function findRun(keep: boolean) {
  const words = queryWords(findField().value);
  find.hits = words.length
    ? [
        ...session.board.cards
          .filter(c => !c.hidden && hasAll(words, findText(c)))
          .map(c => ({ id: c.id, wire: false, at: c })),
        ...session.board.wires.filter(l => hasAll(words, findWireText(l))).flatMap(wireHit),
      ].sort(readingOrder)
    : [];
  find.i = keep && find.i < find.hits.length ? find.i : 0;
  find.cur = find.hits[find.i]?.id || null;
  find.set = find.hits.length ? new Set(find.hits.map(c => c.id)) : null;
  const tray = words.length ? session.board.tray.filter(c => hasAll(words, findText(c))).length : 0;
  $('fbCount').textContent = !words.length
    ? 'Type to find'
    : find.hits.length
      ? `${find.i + 1} of ${find.hits.length}${tray ? ` · +${tray} in Unsorted` : ''}`
      : tray
        ? `${tray} in Unsorted`
        : 'No matches';
  $('fbCount').classList.toggle('none', !!words.length && !find.hits.length);
  elementById('fbPrev', HTMLButtonElement).disabled = elementById('fbNext', HTMLButtonElement).disabled =
    find.hits.length < 2;
  applyDim();
  const cur = find.hits[find.i];
  // a wire it is on is selected, which shows its words whole; a card it is on leaves no wire selected
  if (cur?.wire) selectWire(cur.id);
  else if (session.selWire) selectWire(null);
  if (cur) glideTo([cur.at]);
  return find.hits.length;
}

function findStep(d: number) {
  if (find.hits.length < 2) return;
  find.i = (find.i + d + find.hits.length) % find.hits.length;
  findRun(true);
}

function findOpen(query = '') {
  find.on = true;
  hold('magnifier', true);
  myraOpen(false);
  selectOnly([]);
  $('findBar').hidden = false;
  findField().value = query;
  const n = findRun(false);
  // in place, at the width its count gives it, before its field takes focus, which puts the field's clear button there
  floatModeBar();
  findField().focus();
  findField().select();
  return n;
}

export function findClose(keep?: boolean) {
  if (!find.on) return;
  hold('magnifier', false);
  if (keep && find.cur && byId(find.cur)) selectOnly([find.cur]);
  find.on = false;
  find.set = find.cur = null;
  find.hits = [];
  $('findBar').hidden = true;
  applyDim();
}

let findT: ReturnType<typeof setTimeout> | undefined;

export function slashFind(arg: string) {
  const q = arg.trim();
  if (!q) {
    findOpen();
    return reply('Type what to look for in the find bar ✦');
  }
  const n = findOpen(q);
  reply(n ? `Found ${foundWhat()} for “${q}”. Step through them with the find bar ✦` : `Nothing for “${q}”.`);
}

export function slashTag(arg: string) {
  const t = cleanTag(arg).toLowerCase(),
    all = session.board.tags || [];
  if (!t)
    return reply(
      all.length
        ? 'Tags on this board: ' +
            all
              .map(
                x =>
                  `#${x} (${session.board.cards.filter(c => (c.tags || []).some(y => y.toLowerCase() === x.toLowerCase())).length})`,
              )
              .join(', ') +
            '. Try /tag ' +
            all[0] +
            ' ✦'
        : 'No tags on this board yet. Type # in a note to add one ✦',
    );
  const n = findOpen(`#${t}`);
  reply(n ? `Found ${foundWhat()} tagged #${t}. Step through them with the find bar ✦` : `Nothing tagged #${t}.`);
}

// Ctrl+F: Myra's chat opens ready to search. A draft in her box stays, so the find bar opens on its own.
export function startFind() {
  if (!session.board) return;
  if (find.on) {
    findField().focus();
    findField().select();
    return;
  }
  const el = textField('mcInput'),
    had = /^\/find /i.test(el.value);
  if (el.value.trim() && !/^\/find\b/i.test(el.value)) {
    findOpen();
    return;
  }
  myraOpen(true);
  if (!had) setChatText('/find ');
  el.focus();
  el.setSelectionRange(had ? 6 : el.value.length, el.value.length);
}
export function initFind() {
  $('fbQ').addEventListener('input', () => {
    clearTimeout(findT);
    findT = setTimeout(() => findRun(false), 120);
  });

  $('fbQ').addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(findT);
      findStep(e.shiftKey ? -1 : 1);
    }
    if (e.key === 'Escape') findClose(true);
  });

  $('fbNext').onclick = () => findStep(1);
  $('fbPrev').onclick = () => findStep(-1);
  $('fbX').onclick = () => findClose(true);
}
