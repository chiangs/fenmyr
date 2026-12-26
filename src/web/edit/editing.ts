import { hasName, hasTitle, mainName, partName, setMainWords } from '../../shared/cardTypes.ts';
import { mintId } from '../../shared/mintId.ts';
import type { CardOf } from '../../shared/model.ts';
import { showCard } from '../canvas/offView.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { openCanvas, renameChild } from '../cards/canvas.ts';
import { renameKanbanCol } from '../cards/kanban.ts';
import { wireLinkInput } from '../cards/links.ts';
import { cardsEl } from '../core/dom.ts';
import { endAdding, save, startAdding, typedAdding } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { openDoc } from '../docs/editor.ts';
import { editField, editLabel, FIELD_ATTRS, fitText, nameField } from '../edit/text.ts';
import { wireTagTyping } from '../features/tags.ts';
import { holdForEdit } from '../myra/held.ts';
import { editHtmlOf } from '../richtext/render.ts';
import { openColor } from '../ui/colorPicker.ts';
import { cardEl, closestTo } from '../ui/dom.ts';
import { openVaultNote } from '../vault/notes.ts';
import { keepEditedBody } from './noteBody.ts';
import { wireNoteKeys } from './noteKeys.ts';

// note text boxes already listening for Tab and Shift+Tab to the label and the title
const wiredHops = new WeakSet<HTMLElement>();
// redrawing a body between edits would strand Chromium's undo history
const drawnForTyping = new WeakSet<HTMLElement>();

export function startEdit(id: string, target?: Element | null) {
  const el = cardEl(id),
    c = byId(id);
  if (!el || !c) return;
  // a card that isn't drawn can't take the focus
  showCard(id);
  const field = (selector: string) => {
    const f = el.querySelector(selector);
    return f instanceof HTMLElement ? f : null;
  };
  // edit the words in one part of the card
  const editIn = (selector: string, name: string, set: (v: string) => void, done?: () => void) => {
    const f = field(selector);
    if (f) editField(el, f, name, set, done);
  };
  if (target?.closest('.card-label')) return editLabel(c);
  const setTitle = (v: string) => {
    if (hasTitle(c)) c.title = v;
  };
  const titleEl = target?.closest('.note-title') ? field('.note-title') : null;
  if (titleEl && c.type === 'note') {
    editField(el, titleEl, partName(c.type, 'title'), setTitle);
    titleEl.addEventListener(
      'keydown',
      ev => {
        if ((ev.key === 'Enter' || ev.key === 'Tab') && !ev.shiftKey) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          titleEl.onblur = null;
          endEdit();
          save();
          startEdit(c.id);
        }
      },
      { capture: true, once: false },
    );
    return;
  }
  const kh = closestTo(target ?? null, '.kb-h');
  if (c.type === 'collection' && c.kanban && kh) {
    renameKanbanCol(c, Number(kh.dataset.k), false);
    return;
  }
  const setText = (v: string) => setMainWords(c, v);
  const setName = (v: string) => {
    if (hasName(c)) c.name = v;
  };
  if (c.type === 'collection') return editIn('.collection-header .text', partName(c.type, 'name'), setName);
  if (c.type === 'screen') return editIn('.screen-name', partName(c.type, 'name'), setName);
  if (c.type === 'section') return editIn('.sec-name .text', partName(c.type, 'name'), setName);
  if (c.type === 'font') return editIn('.fs-sample', partName(c.type, 'sample'), setText);
  if (c.type === 'doc' && target && !target.closest('.text')) {
    openDoc(c);
    return;
  }
  if (c.type === 'canvas' && target && !target.closest('.text')) {
    void openCanvas(c);
    return;
  }
  if (c.type === 'doc') return editIn('.text', partName(c.type, 'title'), setTitle);
  if (c.type === 'vaultNote') return openVaultNote(c);
  if (c.type === 'canvas') return editIn('.text', partName(c.type, 'title'), setTitle, () => renameChild(c));
  if (c.type === 'link' && !c.url) return wireLinkInput(c);
  if (c.type === 'voiceMemo') {
    if (target?.closest('.memo-tx') && c.transcript) return editIn('.memo-tx', partName(c.type, 'transcript'), setText);
    return editIn('.memo-top .text', partName(c.type, 'title'), setTitle);
  }
  const li = closestTo(target ?? null, 'li', HTMLElement),
    sp = li?.querySelector('span');
  if (li && sp instanceof HTMLElement && c.type === 'checklist') {
    const i = Number(li.dataset.i),
      items = (c.items ??= []);
    const drop = () => {
      items.splice(i, 1);
      const back = endAdding(c);
      renderCard(c);
      if (back) renderWires();
      else fitText(c);
      save();
    };
    editField(
      el,
      sp,
      null,
      v => {
        const item = items[i];
        if (item) item.t = v;
        typedAdding();
      },
      () => {
        const item = items[i];
        if (item && !item.t.trim()) drop();
        else endAdding(c);
      },
    );
    sp.addEventListener(
      'keydown',
      ev => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          if (!items[i]?.t.trim()) return sp.blur();
          sp.onblur = null;
          endEdit();
          endAdding(c);
          items.splice(i + 1, 0, { t: '', done: false });
          renderCard(c);
          fitText(c);
          save();
          setTimeout(() => editItem(c.id, items[i + 1]?.id), 0);
        } else if (ev.key === 'Backspace' && !sp.textContent) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          sp.onblur = null;
          endEdit();
          const before = items[i - 1];
          drop();
          if (before) setTimeout(() => editItem(c.id, before.id, true), 0);
          else selectOnly([c.id]);
        }
      },
      true,
    );
    return;
  }
  if (c.type === 'link') {
    const description = target?.closest('.meta span');
    return editIn(
      description ? '.meta span' : '.meta b',
      partName(c.type, description ? 'description' : 'title'),
      v => {
        if (description) c.description = v;
        else c.title = v;
      },
    );
  }
  if (c.type === 'image') return editLabel(c);
  if (c.type === 'colour') return openColor(c);
  if (c.type === 'checklist') return editIn('.checklist-title', partName(c.type, 'title'), setTitle);
  const t = field(c.type === 'note' ? '.note-body' : '.text');
  if (!t) return;
  session.editing = id;
  holdForEdit(id);
  el.classList.add('editing');
  if (c.type === 'note' && !drawnForTyping.has(t)) {
    drawnForTyping.add(t);
    t.innerHTML = editHtmlOf(c);
  }
  const own = mainName(c.type);
  if (own) nameField(t, own, true);
  t.contentEditable = 'true';
  t.focus();
  const r = document.createRange();
  r.selectNodeContents(t);
  r.collapse(false);
  const s = getSelection();
  s?.removeAllRanges();
  s?.addRange(r);
  t.oninput = e => {
    // a note's words are kept when the composition ends
    if (c.type === 'note' && e instanceof InputEvent && e.isComposing) return;
    if (c.type === 'note') keepEditedBody(c, t);
    else setMainWords(c, t.innerText.replace(/\n$/, ''));
    fitText(c);
    save();
  };
  t.onblur = () => endEdit();
  if (c.type === 'note') {
    wireTagTyping(c, t);
    wireNoteKeys(t);
    if (!wiredHops.has(t)) {
      wiredHops.add(t);
      // a note reads title, body, label from the top; a list item keeps Tab for indent because wireNoteKeys listens first
      t.addEventListener(
        'keydown',
        ev => {
          if (ev.key !== 'Tab' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
          if (!ev.shiftKey && !c.label) return;
          ev.preventDefault();
          ev.stopImmediatePropagation();
          t.onblur = null;
          endEdit();
          save();
          if (ev.shiftKey) startEdit(c.id, cardsEl.querySelector(`[data-id="${c.id}"] .note-title`));
          else editLabel(c);
        },
        true,
      );
    }
  }
}

// Starts editing a checklist's item. `end` puts the caret after its words. By the item's id, as another computer's edits
// may land first and move it.
function editItem(id: string, item: string | undefined, end?: boolean) {
  const c = byId(id),
    i = c?.type === 'checklist' ? (c.items ?? []).findIndex(it => it.id === item) : -1,
    words = cardsEl.querySelector(`[data-id="${id}"] li[data-i="${i}"] span`);
  if (!words) return;
  startEdit(id, words);
  if (!end) return;
  const r = document.createRange();
  r.selectNodeContents(words);
  r.collapse(false);
  const s = getSelection();
  s?.removeAllRanges();
  s?.addRange(r);
}

/** Adds an empty item at the end of a checklist and starts editing it. The words being typed elsewhere are kept first. The
 *  edit starts within the click, so what waits for typing on the board to end goes on waiting. */
export function addItem(c: CardOf<'checklist'>) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const id = mintId();
  startAdding(c, id);
  c.items = [...(c.items ?? []), { t: '', done: false, id }];
  renderCard(c);
  fitText(c);
  save();
  editItem(c.id, id);
}

const editEnded: ((id: string) => void)[] = [];
export const onEditEnd = (f: (id: string) => void) => {
  editEnded.push(f);
};

export function endEdit() {
  const id = session.editing;
  if (!id) return;
  const el = cardEl(id);
  if (el) {
    el.classList.remove('editing');
    for (const n of el.querySelectorAll('[contenteditable]')) {
      if (n instanceof HTMLElement) n.contentEditable = 'false';
      for (const k of FIELD_ATTRS) n.removeAttribute(k);
    }
  }
  session.editing = null;
  holdForEdit(null);
  for (const f of editEnded) f(id);
}
