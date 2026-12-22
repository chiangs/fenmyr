import type { ChatMsg, SavedChat } from '../../shared/chat.ts';
import type { Board } from '../../shared/model.ts';
import { uid } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { tourOffer, tourOfferGone } from '../proto/tourOffer.ts';
import { settings } from '../settings/settings.ts';
import { child, closestTo, esc, textField } from '../ui/dom.ts';
import { type Act, storedOf } from './acts.ts';
import { renderGreeting } from './emptyChat.ts';
import { drawActs } from './replyView.ts';
import { paintStatus } from './status.ts';
import { paintSend } from './stop.ts';

// earlier chats: when chats are saved with the board, New chat puts the current one away (the last 10 are kept) and Earlier chats brings one back
const CHATS_KEPT = 10;

// A prototype board always keeps its chat, whatever Settings says. It's the record of how the prototype was built.
export const chatKeep = (): string => (session.board?.kind === 'prototype' ? 'board' : settings.chatKeep);

const keepsHistory = () => chatKeep() === 'board' && !!session.board;

// A prototype's one chat is the record of every build, so it keeps its last 500 whatever the setting says
const PROTO_KEPT = 500;
const keptOf = (b: Board) => (b.kind === 'prototype' ? PROTO_KEPT : Number(settings.chatMax) || 60);

// The earlier chat a prototype has open to read. It can outlive its board, so it counts only while the board has it.
let reading: SavedChat | undefined;

export function archiveChat() {
  const msgs = session.board?.chat ?? [],
    first = msgs.find(m => m.who === 'me') || msgs[0];
  if (!keepsHistory() || !first) return;
  session.board.chats = [
    {
      id: uid(),
      title: String(first.text || 'Chat')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 70),
      t: msgs.at(-1)?.t || Date.now(),
      msgs,
    },
    ...(session.board.chats || []),
  ].slice(0, CHATS_KEPT);
}

const whenText = (t: number) => {
  const d = new Date(t),
    days = Math.floor((Date.now() - t) / 864e5);
  return days < 1
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : days < 7
      ? d.toLocaleDateString([], { weekday: 'short' })
      : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

// Her buttons there were for the board as it was then, so none show
function renderReading(list: HTMLElement, c: SavedChat) {
  const when = esc(whenText(c.t));
  list.innerHTML = `<div class="mc-hist"><div class="mh-top"><button class="mc-btn" data-h="back">← Back to the chat</button><span>An earlier chat, from ${when}. Read only.</span></div></div>`;
  for (const m of c.msgs) list.appendChild(msgEl(m, []));
  list.scrollTop = 0;
}

function renderHistory() {
  const list = $('mcList'),
    chats = session.board.chats || [];
  list.onclick = e => {
    const a = closestTo(e.target, '[data-h]')?.dataset.h;
    if (!a) return;
    e.stopPropagation();
    const i = Number(closestTo(e.target, '.mh-row')?.dataset.i);
    if (a === 'back') {
      appState.histOpen = false;
      return renderChat();
    }
    if (a === 'del') {
      const del = closestTo(e.target, '.mh-del');
      if (!del) return;
      if (!del.classList.contains('sure')) {
        del.classList.add('sure');
        del.textContent = 'Delete?';
        return;
      }
      chats.splice(i, 1);
      save();
      return renderChat();
    }
    if (a === 'open' && session.board.kind === 'prototype') {
      reading = chats[i];
      renderChat();
      return child(list, '[data-h="back"]').focus();
    }
    if (a === 'open') {
      const c = chats.splice(i, 1)[0];
      if (!c) return;
      archiveChat();
      // her buttons there were for the board as it was then, so the chat comes back without them
      for (const m of c.msgs) delete m.acts;
      session.board.chat = c.msgs;
      save();
      appState.histOpen = false;
      renderChat();
      textField('mcInput').focus();
    }
  };
  if (reading && chats.includes(reading)) return renderReading(list, reading);
  const none =
    session.board.kind === 'prototype'
      ? 'No earlier chats.'
      : 'No earlier chats yet. New chat puts the current one here.';
  list.innerHTML =
    `<div class="mc-hist"><div class="mh-top"><button class="mc-btn" data-h="back">← Back to this chat</button><span>Earlier chats on this board</span></div>` +
    (chats.length
      ? chats
          .map((c, i) => {
            const when = esc(whenText(c.t)),
              n = c.msgs.length,
              count = `${n} message${n === 1 ? '' : 's'}`;
            return `<div class="mh-row" data-i="${i}"><button class="mh-open" data-h="open"><b></b><small>${when} · ${count}</small></button><button class="mh-del" data-h="del" data-tip="Delete this chat" aria-label="Delete this chat">×</button></div>`;
          })
          .join('')
      : `<div class="mc-empty">${none}</div>`) +
    '</div>';
  for (const r of list.querySelectorAll('.mh-row')) {
    const title = r.querySelector('b'),
      i = r instanceof HTMLElement ? Number(r.dataset.i) : -1;
    if (title) title.textContent = chats[i]?.title ?? '';
  }
}

// each message's buttons and boxes as they show, so one can be drawn again on its own
const partsOf = new WeakMap<ChatMsg, HTMLElement>();

// Her file names, in backticks, show in code font, as when she explains a prototype's code. Built as text nodes, so
// nothing she says is read as markup. Her bubble lays its children out as a column (it shares .myra with her figure), so
// a line with code is one span, or each piece would sit on a line of its own.
function withCode(d: HTMLElement, text: string) {
  const pieces = text.split(/`([^`\n]+)`/);
  if (pieces.length === 1) return void (d.textContent = text);
  const line = d.appendChild(document.createElement('span'));
  for (const [i, piece] of pieces.entries())
    if (i % 2) line.appendChild(document.createElement('code')).textContent = piece;
    else if (piece) line.append(piece);
}

// the small word under a question that was stopped before she answered
function stoppedMark(d: HTMLElement) {
  const mark = d.appendChild(document.createElement('small'));
  mark.className = 'mc-stopped';
  mark.textContent = 'Stopped';
}

// A message with no words, such as a build's block, is only its parts, so it draws as a card, not a speech bubble.
function msgEl(m: ChatMsg, acts: readonly Act[] = m.acts ?? []) {
  const d = document.createElement('div'),
    parts = document.createElement('div');
  d.className = m.text ? `mc-msg ${m.who}` : `mc-msg ${m.who} bare`;
  if (m.who === 'myra') withCode(d, m.text);
  else d.textContent = m.text;
  parts.className = 'm-parts';
  d.appendChild(parts);
  partsOf.set(m, parts);
  drawActs(parts, m, acts);
  if (m.stopped) stoppedMark(d);
  return d;
}

/** Marks the person's line as stopped, in the chat showing it and in the one kept with the board. */
export function markStopped(m: ChatMsg) {
  if (m.stopped) return;
  m.stopped = true;
  const d = partsOf.get(m)?.parentElement;
  if (d?.isConnected) stoppedMark(d);
  if (chatKeep() === 'board') save();
}

/** Moves keyboard focus onto a line of the open chat, as when the button that had it has gone. */
export function focusMsg(m: ChatMsg) {
  const d = partsOf.get(m)?.parentElement;
  if (!d?.isConnected) return;
  d.tabIndex = -1;
  d.focus();
}

/** Draws messages of the open chat again from the buttons they keep, leaving every other line and its buttons as they
 *  are, and the list at the bottom when it was. For lines whose buttons are all kept, such as a build's. The scroll is
 *  read once and set once, since reading it after each draw would lay the whole list out again per line. */
export function redrawMsgs(msgs: Iterable<ChatMsg>) {
  const list = $('mcList'),
    atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 2;
  for (const m of msgs) {
    const parts = partsOf.get(m);
    if (parts?.isConnected) drawActs(parts, m, m.acts ?? []);
  }
  if (atBottom) list.scrollTop = list.scrollHeight;
}

export function renderChat() {
  paintSend();
  $('mcHist').hidden = !(keepsHistory() && ((session.board.chats || []).length || appState.histOpen));
  $('mcHist').classList.toggle('on', appState.histOpen);
  if (appState.histOpen && keepsHistory()) return renderHistory();
  appState.histOpen = false;
  reading = undefined;
  const list = $('mcList');
  list.onclick = null;
  list.innerHTML = '';
  const msgs = chatLog(),
    offer = tourOffer();
  if (!msgs.length) {
    renderGreeting(list);
    if (offer) list.append(offer);
    return;
  }
  msgs.forEach(m => {
    list.appendChild(msgEl(m));
  });
  if (offer) list.append(offer);
  // a chat reopened while she is still answering gets her dots back
  paintStatus();
  list.scrollTop = list.scrollHeight;
}

// where a chat lives depends on Settings: saved with the board, kept only until Myra quits, or not kept at all
// board id → its chat, when chats aren't saved with the board
export const sessionChats: Record<string, ChatMsg[]> = {};

export function chatLog(): ChatMsg[] {
  if (!session.board) return [];
  if (chatKeep() === 'board') return (session.board.chat = session.board.chat || []);
  return (sessionChats[session.board.id] ??= []);
}

const append = (log: ChatMsg[], b: Board, m: ChatMsg) => {
  log.push(m);
  if (log.length > keptOf(b)) log.splice(0, log.length - keptOf(b));
};

/** Appends to the chat a board keeps, open or not, trimmed as its own chat is. The caller writes the board. */
export const pushMsg = (b: Board, m: ChatMsg) => append((b.chat ??= []), b, m);

// Shows the line with all of `acts` and keeps the stored kinds on the message, which it returns.
export function addMsg(who: string, text: string, acts: readonly Act[] = []) {
  if (!session.board) return;
  if (appState.histOpen) {
    appState.histOpen = false;
    renderChat();
  }
  const m: ChatMsg = { who, text, t: Date.now() },
    stored = storedOf(acts);
  if (stored.length) m.acts = stored;
  append(chatLog(), session.board, m);
  if (chatKeep() === 'board') save();
  appendMsg(m, acts);
  return m;
}

// below the lines showing, whose buttons a redraw would lose when they are a question's closures
function appendMsg(m: ChatMsg, acts?: readonly Act[]) {
  const list = $('mcList');
  list.querySelector('.mc-empty')?.remove();
  if (m.who === 'me') tourOfferGone();
  // her lines go above the tour's offer, which stays under what she has said
  list.insertBefore(msgEl(m, acts), list.querySelector(':scope > .mc-offer'));
  list.scrollTop = list.scrollHeight;
}

/** Shows lines just added to the open board's chat, leaving the lines showing and their buttons as they are. */
export function showAdded(msgs: readonly ChatMsg[]) {
  if (appState.histOpen) {
    appState.histOpen = false;
    return renderChat();
  }
  for (const m of msgs) appendMsg(m);
}
