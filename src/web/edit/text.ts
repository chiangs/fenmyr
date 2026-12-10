import { partName, partWord } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { showCard } from '../canvas/offView.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { parentOf } from '../cards/collection.ts';
import { save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { holdForEdit } from '../myra/held.ts';
import { cardEl } from '../ui/dom.ts';
import { endEdit, startEdit } from './editing.ts';

// ---------- editing text ----------
// notes and checklists fit their words, like auto-height in Figma: taller as you type, back down as you delete,
// but never shorter than the height you gave the card yourself (c.userH, remembered the first time typing or a resize
// changes its height, so a card only clicked into is not changed)
export function fitText(c: Card | null | undefined) {
  if (!c || !['note', 'checklist'].includes(c.type) || parentOf(c.id)) return;
  const el = cardEl(c.id),
    b = el?.querySelector('.card-content');
  if (!el || !(b instanceof HTMLElement)) return;
  const was = el.style.height;
  el.style.height = 'auto';
  b.style.height = 'auto';
  const need = Math.ceil(b.offsetHeight) + 2;
  b.style.height = '';
  el.style.height = was;
  const h = Math.max(c.userH ?? c.h, need);
  if (Math.abs(h - c.h) > 1) {
    c.userH ??= c.h;
    c.h = h;
    el.style.height = `${h}px`;
    if (typeof renderWires === 'function') renderWires();
  }
}

// A field reads as a text field to a screen reader only while it can be typed in, and then by the name of the part it holds.
export const FIELD_ATTRS = ['role', 'aria-multiline', 'aria-label'];
export function nameField(t: HTMLElement, name: string, multiline: boolean) {
  t.setAttribute('role', 'textbox');
  t.setAttribute('aria-label', name);
  if (multiline) t.setAttribute('aria-multiline', 'true');
}

// any words on a card can be edited: double-click the bit you want (text, list heading, a list item, the little label, a link's title or note)
// `name` is what the part is called (a list item has none)
export function editField(
  el: HTMLElement,
  t: HTMLElement,
  name: string | null,
  set: (text: string) => void,
  done?: () => void,
) {
  session.editing = el.dataset.id ?? null;
  holdForEdit(session.editing);
  if (session.editing) showCard(session.editing);
  el.classList.add('editing');
  t.contentEditable = 'true';
  t.focus();
  const r = document.createRange();
  r.selectNodeContents(t);
  const s = getSelection();
  s?.removeAllRanges();
  s?.addRange(r);
  const oneLine = !t.matches('.card-content > :is(.text, .note-body)'); // notes and titles can wrap; labels, headings and list items are one line
  if (name) nameField(t, name, !oneLine);
  const fc = byId(el.dataset.id ?? '');
  t.oninput = () => {
    set(oneLine ? t.innerText.replace(/\n/g, ' ').trim() : t.innerText.replace(/\n$/, ''));
    fitText(fc);
    save();
  };
  t.onkeydown = ev => {
    if (ev.key === 'Enter' && oneLine) {
      ev.preventDefault();
      t.blur();
    }
  };
  t.onblur = () => {
    endEdit();
    done?.();
  };
}

export function editLabel(c: Card) {
  const el = cardEl(c.id);
  if (!el) return;
  if (!c.label) {
    c.label = partWord(c.type, 'label');
    renderCard(c);
    selectOnly([c.id]);
  }
  const e2 = cardEl(c.id),
    labelEl = e2?.querySelector('.card-label');
  if (!e2 || !(labelEl instanceof HTMLElement)) return;
  editField(
    e2,
    labelEl,
    partName(c.type, 'label'),
    v => (c.label = v.trim()),
    () => {
      if (!c.label) {
        delete c.label;
        renderCard(c);
        selectOnly([c.id]);
        save();
      }
    },
  );
  // Shift+Tab goes back up to a note's words; Tab leaves the card
  if (c.type === 'note')
    labelEl.addEventListener('keydown', ev => {
      if (ev.key !== 'Tab' || !ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      labelEl.blur();
      startEdit(c.id);
    });
}
