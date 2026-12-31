import type { Connections } from '../../shared/ops.ts';
import { removeCards } from '../../shared/removeCards.ts';
import { removable } from '../canvas/lock.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { parentOf } from '../cards/collection.ts';
import { cardsEl } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';
import { GUIDE } from './links.ts';
import { react } from './react.ts';
import { say } from './say.ts';
import { paintStatus } from './status.ts';

// ---------- Myra's helpers: Claude Code, Mobbin, Higgsfield ----------
// Settings → Connections and setup's My thinking show the same switch rows, so their words live here once. The state
// slot sits between the words and the switch, and the words are a label of their own, so Connect never flips the switch.
const HELPER_ROWS = [
  {
    key: 'mobbin',
    set: 'mobbin',
    id: 'Mobbin',
    name: 'Let Myra use Mobbin',
    about: 'Real app screenshots for inspiration. Free with a Mobbin account.',
  },
  {
    key: 'higgsfield',
    set: 'higgs',
    id: 'Higgs',
    name: 'Let Myra use Higgsfield',
    about: "Generates images. It costs credits, so Myra always asks first. You can't turn that check off.",
  },
] as const;

function helperRowHtml(prefix: string, row: (typeof HELPER_ROWS)[number]) {
  const id = `${prefix}${row.id}`,
    { key, set, name, about } = row;
  return `<div class="set-row native-only"><label for="${id}"><b>${name}</b><small>${about}</small></label><span class="conn" data-conn="${key}"></span><input type="checkbox" class="tgl" id="${id}" data-set="${set}"></div>`;
}

/** Puts the helper rows in each [data-helper-rows] place, before start-up binds the switches. */
export function startHelperRows() {
  for (const place of document.querySelectorAll('[data-helper-rows]')) {
    const prefix = place.getAttribute('data-helper-rows') ?? '';
    place.outerHTML = HELPER_ROWS.map(r => helperRowHtml(prefix, r)).join('');
  }
}

let lastConn = 0;
let why: string | undefined;
/** Why the Claude Code that is on this computer can't be used, when the last look found one like that. */
export const claudeWhy = () => why;
const CHECKING = '<em style="color:var(--ink-faint)">checking…</em>';

// a helper with a switch shows its state in that switch's row, so the list in the same section leaves it out
const slotFor = (list: Element, key: keyof Connections) =>
  list.closest('section')?.querySelector(`[data-conn="${key}"]`);

export async function showConnections(force = false) {
  if (!force && Date.now() - lastConn < 5 * 60 * 1000) return;
  lastConn = Date.now();
  const rows: [key: keyof Connections, name: string, url: string, verb: string][] = [
    ['claude', 'Claude Code', GUIDE, 'Set up'],
    ['mobbin', 'Mobbin', 'https://claude.ai/settings/connectors', 'Connect'],
    ['higgsfield', 'Higgsfield', 'https://claude.ai/settings/connectors', 'Connect'],
  ];
  const els = [...document.querySelectorAll('.conns')];
  els.forEach(el => {
    if (el.children.length) return;
    for (const [k, name] of rows) {
      const slot = slotFor(el, k);
      if (slot) slot.innerHTML = CHECKING;
      else el.insertAdjacentHTML('beforeend', `<div class="conn"><span class="dot"></span>${name}${CHECKING}</div>`);
    }
  });
  const c = await Fenmyr.connections().catch(() => null),
    // the browser version can't reach any of them, so it offers no buttons
    inBrowser = !Fenmyr.native;
  if (!inBrowser) {
    appState.haveClaude = !!c?.claude;
    why = c?.claudeWhy;
    paintStatus();
  }
  // what a helper says about itself: ready, or the one button that gets it there
  const state = ([k, name, url, verb]: (typeof rows)[number]): HTMLElement[] => {
    if (c?.[k]) {
      const em = document.createElement('em');
      em.textContent = 'ready';
      return [em];
    }
    if (inBrowser) return [];
    const b = document.createElement('button');
    b.textContent = verb;
    // Connect clears the 5-minute wait, so the app looks again the moment they come back from claude.ai
    b.onclick = () => {
      lastConn = 0;
      if (k === 'claude' && c?.claudeWhy) return say(c.claudeWhy, 0);
      Fenmyr.openURL(url);
      say(
        k === 'claude'
          ? 'Follow the steps on that page, then come back. I’ll notice as soon as Claude Code is ready!'
          : `Connect ${name} in your Claude settings (Connectors), then come back. I'll check again when you reopen me ✦`,
        9000,
      );
    };
    return [b];
  };
  els.forEach(el => {
    el.innerHTML = '';
    rows.forEach(row => {
      const [k, name] = row,
        slot = slotFor(el, k);
      if (slot) {
        slot.replaceChildren(...state(row));
        return;
      }
      const r = document.createElement('div');
      r.className = `conn${c?.[k] ? ' on' : ''}`;
      r.innerHTML = `<span class="dot"></span>${name}`;
      r.append(...state(row));
      el.appendChild(r);
    });
  });
}

// so many cards gone at once that she is startled; a cut isn't a loss, since they are on the clipboard
const MANY_GONE = 5;

export function removeSelected(how: 'delete' | 'cut' = 'delete') {
  const gone = removable(session.sel, how),
    kept = [...session.sel].filter(id => !gone.has(id));
  if (!gone.size) return;
  const out = removeCards(session.board, gone, { respectLock: true });
  if (how === 'delete' && out.length >= MANY_GONE) react('manyDeleted');
  gone.forEach(id => {
    cardEl(id)?.remove();
  });
  if (kept.length) selectOnly(kept);
  else session.sel.clear();
  for (const el of cardsEl.querySelectorAll('.card.inside'))
    if (el instanceof HTMLElement && !parentOf(el.dataset.id ?? '')) el.classList.remove('inside');
  renderWires();
  save();
}
export function initConnections() {
  addEventListener('focus', () => showConnections());
}
