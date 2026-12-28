import { calledBy, hasPart, labelOf, nounOf, partName, typesWithPart } from '../../shared/cardTypes.ts';
import { type Card, isRecord } from '../../shared/model.ts';
import { selectOnly } from '../canvas/selection.ts';
import { cardsEl } from '../core/dom.ts';
import { remember, save, whenWritten } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { fitText } from '../edit/text.ts';
import { closeHome } from '../library/home.ts';
import { openBoard } from '../library/openBoard.ts';
import { bdNow } from '../myra/birthday.ts';
import { chirp, reply, say } from '../myra/say.ts';
import { showWhatMyraMade } from '../myra/showMade.ts';
import { calledAs } from '../richtext/render.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { osNotify } from './timer.ts';

// one card with a due, on any board: b the board, c the card, k its type ('' in an entry from before the index kept it), d its
// due, t when to remind, n what it is called, bn the board's name
export type DueItem = { b: string; c: string; k: string; d: string; t: number; n: string; bn: string };
type DueIndex = Record<string, DueItem>;

export function readIndex(): DueIndex {
  const raw = lsRead(DUE_KEY, {}),
    out: DueIndex = {};
  if (!isRecord(raw)) return out;
  for (const [k, it] of Object.entries(raw)) {
    if (!isRecord(it)) continue;
    const { b, c, k: kind, d, t, n, bn } = it;
    if (typeof b === 'string' && typeof c === 'string' && typeof d === 'string' && typeof t === 'number')
      out[k] = {
        b,
        c,
        k: typeof kind === 'string' ? kind : '',
        d,
        t,
        n: typeof n === 'string' ? n : 'Card',
        bn: typeof bn === 'string' ? bn : '',
      };
  }
  return out;
}
// what was already announced: key → the due it was announced for
function readFired(): Record<string, string> {
  const raw = lsRead(DUE_FIRED, {}),
    out: Record<string, string> = {};
  if (isRecord(raw)) for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') out[k] = v;
  return out;
}

// ---------- slash commands: a list of what Myra can do right here, no thinking needed (typing / opens it; Ctrl+F starts /find) ----------
// ---------- a Due on a note or a checklist: a chip on the card's bottom edge, a reminder when it comes due ----------
// A card's due is "2026-11-04" (the end of that day; the reminder comes at 9:00) or "2026-11-04T15:30". The reminders come from a small index kept in localStorage (every card with a due, on any board you have opened),
// so nothing needs to open or scan the other boards, and one timer is armed for the next moment that matters: a reminder, a chip turning amber (24 hours to go) or red (overdue).
// the types whose parts table gives them a Due: a note and a checklist
export const hasDue = (c: { type: string }) => hasPart(c.type, 'due');
export const DUE_KEY = 'fenmyr:due';
export const DUE_FIRED = 'fenmyr:dueFired';
const DUE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

// What the cards due are called in a sentence: "2 checklists" when they are all one kind, else "3 cards", which is also what
// an entry from before the index kept the kind says. A card that was due when it was last seen can be gone, so one is told
// by its kind too.
const kindOf = (it: DueItem, n = 1) => (it.k ? nounOf({ type: it.k }, n) : n === 1 ? 'card' : 'cards');
function cardsDue(items: readonly DueItem[]) {
  const [first] = items,
    same = first && items.every(it => it.k === first.k);
  return `${items.length} ${first && same ? kindOf(first, items.length) : 'cards'}`;
}
// what can have a Due ("note or checklist") and what the part is called, both from the parts table
const DUE_ON = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(
  typesWithPart('due').map(type => nounOf({ type }, 1)),
);
const DUE_NAME = partName('note', 'due');

export const lsRead = (k: string, d: unknown): unknown => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') || d;
  } catch {
    return d;
  }
};
const lsWrite = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    // ignores on purpose: storage can be blocked or full; the index is made again from a board each time it is opened
  } catch (_e) {}
};

export function dueDate(d: unknown) {
  if (typeof d !== 'string' || !DUE_RE.test(d)) return null;
  const t = new Date(d.length > 10 ? d : `${d}T23:59`);
  return Number.isNaN(t.getTime()) ? null : t;
}

const dueRemindAt = (d: string) => {
  const t = dueDate(d);
  return t && (d.length > 10 ? t : new Date(`${d}T09:00`));
};

export function dueState(d: unknown) {
  const t = dueDate(d);
  if (!t) return '';
  const ms = t.getTime() - Date.now();
  return ms < 0 ? 'over' : ms < 864e5 ? 'soon' : '';
}

export function dueText(d: unknown) {
  const t = dueDate(d);
  if (!t || typeof d !== 'string') return '';
  const day = t.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return d.length > 10 ? `${day} · ${t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : day;
}

export const dueChip = (c: Card) => {
  if (!hasDue(c) || !dueDate(c.due)) return '';
  const state = dueState(c.due),
    when = esc(dueText(c.due)),
    over = state === 'over',
    // the red of an overdue chip is never the only cue: it also has its own icon and says so
    icon = Icon(over ? 'warning' : 'clock', { size: 12 }),
    word = over ? 'Overdue · ' : '',
    tip = over ? 'Overdue, was due' : 'Due';
  return `<div class="due ${state}" data-tip="${tip} ${when}">${icon}<span>${word}${when}</span></div>`;
};

// A raised or splash card shows its Due in a row of its own under its tags, inside the card, so tags that wrap push it down and it
// never hangs into the next card; a flat card, a picture of the board, Clear and Lantern show the chip that hangs below it. Both
// are drawn, and the card style shows one (web/style.css), so changing the style needs no redraw
export const dueRow = (c: Card) => {
  const chip = dueChip(c);
  return chip && `<div class="due-row">${chip}</div>`;
};

function dueChips() {
  cardsEl.querySelectorAll('.card .due').forEach(ch => {
    const holder = ch.closest('.card'),
      c = holder instanceof HTMLElement ? byId(holder.dataset.id ?? '') : undefined;
    if (!c) return;
    const state = dueState(c.due);
    // a chip that turns overdue changes its icon and words too, so it is drawn again
    if (ch.classList.contains('over') !== (state === 'over')) ch.outerHTML = dueChip(c);
    else ch.className = `due ${state}`;
  });
}

export function setDue(c: Card, v: string) {
  remember();
  if (dueDate(v)) c.due = v;
  else delete c.due;
  const el = cardEl(c.id);
  if (el) {
    for (const d of el.querySelectorAll('.due, .due-row')) d.remove();
    const row = dueRow(c),
      content = el.querySelector(':scope > .card-content');
    content?.insertAdjacentHTML('beforeend', row);
    // web/style.css lays out a list that holds the row by this class
    content?.classList.toggle('with-due', !!row);
    el.insertAdjacentHTML('beforeend', dueChip(c));
    fitText(c);
  }
  save();
  dueIndex(true);
}

const dueSigs = new Map<string, string>();
let dueT: ReturnType<typeof setTimeout> | undefined;
export const dueHeld: DueItem[] = [];
// dueHold: at start-up reminders wait until the greeting has been said
export function dueIndex(force = false) {
  if (!session.board) return;
  const mine = session.board.cards.filter(c => hasDue(c) && dueDate(c.due)),
    sig = `${mine.map(c => `${c.id}|${c.due}|${calledBy(c)}`).join('\n')}|${session.board.name}`;
  if (!force && dueSigs.get(session.board.id) === sig) return;
  dueSigs.set(session.board.id, sig); // saving happens all the time; only a change to the due notes touches the index
  const idx = readIndex();
  for (const [k, it] of Object.entries(idx)) if (it.b === session.board.id) delete idx[k];
  mine.forEach(c => {
    const d = c.due ?? '',
      at = dueRemindAt(d);
    if (!at) return;
    idx[`${session.board.id}:${c.id}`] = {
      b: session.board.id,
      c: c.id,
      d,
      t: at.getTime(),
      k: c.type,
      n: (calledAs(c) || labelOf(c.type)).replace(/\s+/g, ' ').trim().slice(0, 60),
      bn: session.board.name,
    };
  });
  const keys = Object.keys(idx),
    now = Date.now();
  keys.forEach(k => {
    if ((idx[k]?.t ?? 0) < now - 30 * 864e5) delete idx[k];
  }); // a month overdue and long since announced: forget it
  const left = Object.keys(idx);
  if (left.length > 500)
    left
      .sort((a, b) => Math.abs((idx[b]?.t ?? 0) - now) - Math.abs((idx[a]?.t ?? 0) - now))
      .slice(0, left.length - 500)
      .forEach(k => {
        delete idx[k];
      });
  lsWrite(DUE_KEY, idx);
  dueArm();
}

export function dueForget(boardId: string) {
  const idx = readIndex();
  let n = 0;
  for (const [k, it] of Object.entries(idx))
    if (it.b === boardId) {
      delete idx[k];
      n++;
    }
  dueSigs.delete(boardId);
  if (n) {
    lsWrite(DUE_KEY, idx);
    dueArm();
  }
}

export function dueArm() {
  clearTimeout(dueT);
  const idx = readIndex(),
    fired = readFired(),
    now = Date.now();
  const ready = Object.entries(idx).filter(([k, it]) => it.t <= now && fired[k] !== it.d);
  if (ready.length) {
    ready.forEach(([k, it]) => {
      fired[k] = it.d;
    });
    Object.keys(fired).forEach(k => {
      if (!idx[k]) delete fired[k];
    });
    lsWrite(DUE_FIRED, fired);
    const its = ready.map(([, it]) => it);
    if (appState.dueHold) dueHeld.push(...its);
    else dueAnnounce(its);
  }
  dueChips();
  let next = Infinity;
  Object.entries(idx).forEach(([k, it]) => {
    const due = dueDate(it.d)?.getTime() ?? 0;
    [fired[k] === it.d ? Infinity : it.t, due - 864e5, due].forEach(t => {
      if (t > now && t < next) next = t;
    });
  });
  if (next < Infinity) dueT = setTimeout(dueArm, Math.min(next - now + 50, 2147e6));
}

export async function dueJump(it: DueItem) {
  if (!session.board || session.board.id !== it.b) {
    if (!(await openBoard(it.b))) return;
    closeHome();
  }
  const c = byId(it.c);
  if (c) {
    selectOnly([c.id]);
    showWhatMyraMade([c]);
  } else chirp(`That ${kindOf(it)} is no longer on its board ✦`, 3500);
}

export function dueAnnounce(items: DueItem[]) {
  const late = (it: DueItem) => Date.now() - it.t > 10 * 6e4,
    where = (it: DueItem) => (session.board && session.board.id === it.b ? '' : ` on “${it.bn}”`);
  const first = items[0];
  if (!first) return;
  if (items.length === 1) {
    const it = first,
      text = `“${it.n}”${where(it)} ${late(it) ? `was due ${dueText(it.d)}` : 'is due now'} ✦`;
    say(text, 0, [{ label: 'Show me', run: () => dueJump(it) }], true);
    osNotify('Due', `${it.n}${where(it)}`);
    return;
  }
  const text =
    `${cardsDue(items)} are due ✦\n` +
    items
      .slice(0, 6)
      .map(it => `• ${it.n}${where(it)}`)
      .join('\n');
  say(text, 0, [{ label: 'Show me', run: () => dueJump(first) }], true);
  osNotify('Due', `${cardsDue(items)} are due`);
}

export function slashDue(arg?: string) {
  const only = (arg || '').trim().toLowerCase(),
    idx = Object.values(readIndex()).sort((a, b) => a.t - b.t),
    now = bdNow(),
    when = (it: DueItem) => dueDate(it.d) ?? new Date(0),
    day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (!idx.length) return reply(`No ${DUE_ON} has a ${DUE_NAME} yet. Pick one and use the calendar button ✦`);
  const over = idx.filter(it => when(it) < now),
    soon = idx.filter(it => when(it) >= now && (only !== 'today' || day(when(it)) === day(now))).slice(0, 8),
    line = (it: DueItem) =>
      `• ${it.n} · ${dueText(it.d)}${session.board && session.board.id === it.b ? '' : ` · ${it.bn}`}`;
  const showOver = only !== 'today',
    showSoon = only !== 'overdue';
  if ((!over.length || !showOver) && (!soon.length || !showSoon))
    return reply(
      only === 'overdue'
        ? 'Nothing is overdue ✦'
        : only === 'today'
          ? 'Nothing else is due today ✦'
          : 'Nothing is overdue or coming up ✦',
    );
  const acts = [...(showOver ? over : []).slice(0, 2), ...(showSoon ? soon : []).slice(0, 3)]
    .slice(0, 3)
    .map(it => ({ label: it.n.slice(0, 22), run: () => dueJump(it) }));
  reply(
    (showOver && over.length ? `Overdue:\n${over.slice(0, 8).map(line).join('\n')}\n` : '') +
      (showSoon && soon.length
        ? (only === 'today' ? 'Due today:\n' : 'Coming up:\n') + soon.map(line).join('\n')
        : '') +
      ' ✦',
    0,
    acts,
  );
}
export function initDueReminders() {
  appState.dueHold = true;
  whenWritten(() => dueIndex());

  addEventListener('focus', () => dueArm());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) dueArm();
  });
}
