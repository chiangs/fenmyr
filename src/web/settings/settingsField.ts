// The search field in Settings' title row: the keys that reach it, the first step of its Esc and its emptying. Opening and
// closing are CSS alone (.set-search in web/style.css). What searches listens for `input` on the field, which every change
// to its words raises, the ones made here too.
import { $ } from '../core/dom.ts';
import { SHORTCUTS } from '../input/keymap.ts';
import { elementById, isTyping } from '../ui/dom.ts';

const field = () => elementById('setSearch', HTMLInputElement);
const settingsOpen = () => $('settings').classList.contains('on');

/** Empties the field, heard as typing is. */
export function emptySettingsField() {
  const input = field();
  if (!input.value) return;
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function keys(e: KeyboardEvent) {
  // Licences and a dialog lie over Settings and have the keyboard
  if (!settingsOpen() || $('licView').classList.contains('on') || document.querySelector('.tdlg-wrap')) return;
  const find = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f',
    slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target);
  if (find || slash) {
    e.preventDefault();
    field().focus();
    if (find) field().select();
  } else if (e.key === 'Escape' && field().value) {
    // on an empty field Esc goes on to close Settings, as it does anywhere in it (input/shortcuts.ts)
    e.preventDefault();
    e.stopImmediatePropagation();
    emptySettingsField();
  }
}

/** Puts the key in the field, as the keymap spells it, and listens for its keys and for Settings closing. */
export function initSettingsField() {
  $('setSearchKey').textContent = SHORTCUTS.find(s => s.id === 'find')?.keys ?? '';
  addEventListener('keydown', keys, true);
  $('setSearchClear').onclick = () => {
    emptySettingsField();
    field().focus();
  };
  // Settings closes by more than one way, and each takes the class off
  new MutationObserver(() => {
    if (!settingsOpen()) emptySettingsField();
  }).observe($('settings'), { attributeFilter: ['class'] });
}
