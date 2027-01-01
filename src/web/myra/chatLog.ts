import { type ChatMsg, clip, type SavedChat } from '../../shared/chat.ts';
import type { Board } from '../../shared/model.ts';
import { uid } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { tourOffer, tourOfferGone } from '../proto/tourOffer.ts';
import { settings } from '../settings/settings.ts';
import { child, closestTo, esc, textField } from '../ui/dom.ts';
import { type Act, storedOf } from './acts.ts';
import { resend } from './askRun.ts';
import { giveBackWords } from './chatDraft.ts';
import { editBox, paintEditBox } from './editBox.ts';
import {
  beginEdit,
  dropSent,
  endEdit,
  keepEditSeen,
  type Line,
  lastSent,
  openEdit,
  type Sent,
  sameLine,
} from './editSent.ts';
import { renderGreeting } from './emptyChat.ts';
import { stoppedMark, withCode } from './msgParts.ts';
import { drawActs } from './replyView.ts';
import { paintStatus } from './status.ts';
import { paintSend } from './stop.ts';

// earlier chats: when chats are saved with the board, New chat puts the current one away (the last 10 are kept) and Earlier chats brings one back
const CHATS_KEPT = 10;

// A prototype board always keeps its chat, whatever Settings says. It's the record of how the prototype was built.
export const chatKeep = (): string => (session.board?.kind === 'prototype' ? 'board' : settings.chatKeep);

const keepsHistory = () => chatKeep() === 'board' && !!session.board;

// How many messages a board keeps. A prototype's one chat is the record of every build, so it keeps more. Both are for the
// size of the board's file: Myra is sent only the last few
const keptOf = (b: Board) => (b.kind === 'prototype' ? 500 : 200);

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
const lineOf = (m: ChatMsg) => partsOf.get(m)?.parentElement;

/** Has the open chat show what can be edited: the box in the place of the message being edited, or the button under the
 *  last message sent for as long as it can be. The list stays at the bottom when it was. */
export const paintEdit = () => keepFocus(placeEdit);

// Runs what draws the chat, or a part of it, and leaves the focus where the person was writing or about to press: a
// letter or a Backspace meant for the box would otherwise act on the board. The box at the bottom takes the focus of an
// Edit and resend that is gone.
function keepFocus(draw: () => void) {
  const had = document.activeElement,
    onButton = !!had?.matches('.mc-edit'),
    inBox = !!had?.closest('.mc-editing');
  draw();
  if (document.activeElement === had || !(had instanceof HTMLElement)) return;
  if (inBox && had.isConnected) had.focus({ preventScroll: true });
  if (onButton)
    ($('mcList').querySelector<HTMLElement>('.mc-edit') ?? textField('mcInput')).focus({ preventScroll: true });
}

function placeEdit() {
  const list = $('mcList'),
    atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 2,
    board = session.board?.id ?? '',
    sent = lastSent(board),
    edit = openEdit(board),
    of = edit?.sent ?? sent,
    m = of && chatLog().findLast(x => sameLine(x, of.line)),
    line = m && lineOf(m),
    was = list.querySelector<HTMLElement>('.mc-edit');
  for (const other of list.querySelectorAll('.mc-msg[hidden]')) other.toggleAttribute('hidden', false);
  for (const box of list.querySelectorAll('.mc-editing')) if (box !== edit?.box) box.remove();
  if (!m || !line?.isConnected || edit) was?.remove();
  if (!m || !line?.isConnected) return;
  if (edit) {
    paintEditBox(edit.box, sent !== edit.sent);
    line.hidden = true;
    if (line.nextElementSibling !== edit.box) line.after(edit.box);
  } else if (line.nextElementSibling !== was || !was) line.after(editButton(m));
  if (atBottom) list.scrollTop = list.scrollHeight;
}

function editButton(m: ChatMsg) {
  $('mcList').querySelector('.mc-edit')?.remove();
  const button = document.createElement('button'),
    icon = Icon('redo', { size: 13 }),
    which = clip(m.text.replace(/\s+/g, ' ').trim(), 60);
  button.type = 'button';
  button.className = 'mc-edit';
  button.innerHTML = `${icon}<span>Edit and resend</span>`;
  button.ariaLabel = `Edit and resend: ${which}`;
  button.onclick = startEdit;
  return button;
}

// Stops nothing: she goes on with the message until it is sent again.
function startEdit() {
  const board = session.board.id,
    sent = lastSent(board);
  if (!sent) return;
  const { box, text, words } = editBox(sent.words, {
    send: words => {
      endEdit(board);
      resend(sent, words, lastSent(board) !== sent);
      paintEdit();
      textField('mcInput').focus();
    },
    cancel: () => {
      const back = openEdit(board)?.giveBack;
      endEdit(board);
      // refused while it was edited: it comes back as any refused message does, and not to be edited too
      if (back) dropSent(board, sent.line);
      back?.();
      paintEdit();
      ($('mcList').querySelector<HTMLElement>('.mc-edit') ?? textField('mcInput')).focus();
    },
  });
  beginEdit(board, { sent, box, words });
  paintEdit();
  text.focus();
  text.setSelectionRange(text.value.length, text.value.length);
  keepEditSeen();
}

// A chat that was put away or trimmed takes its last message out of reach. Words being written in it go to the box at the
// bottom when that is empty. Returns what gives its files back, when it was refused meanwhile.
function letGo(board: string, chat: readonly ChatMsg[]) {
  const gone = (sent: Sent | undefined) => sent && !chat.some(m => sameLine(m, sent.line)),
    edit = openEdit(board);
  if (gone(lastSent(board))) dropSent(board);
  if (!edit || !gone(edit.sent)) return;
  endEdit(board);
  giveBackWords(board, edit.words());
  return edit.giveBack;
}

/** Takes a message of the person's out of the open board's chat, and her line about stopping with it once no other
 *  stopped question is above that. */
export function removeMsg(line: Line) {
  const log = chatLog(),
    at = log.findLastIndex(m => sameLine(m, line));
  if (at < 0) return;
  const told = log[at]?.stopped && log[at + 1]?.text === STOPPED && !log[at - 1]?.stopped;
  for (const m of log.splice(at, told ? 2 : 1)) lineOf(m)?.remove();
  dropSent(session.board.id, line);
  if (chatKeep() === 'board') save();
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

/** What she says once she has stopped, under the questions that were. */
export const STOPPED = 'Okay, I’ve stopped.';

/** Marks the person's line as stopped, in the chat showing it and in the one kept with the board. */
export function markStopped(m: ChatMsg) {
  // the line as the chat has it now, which is another object once its board has been closed and opened again
  const now = chatLog().findLast(x => sameLine(x, m)) ?? m;
  if (now.stopped) return;
  now.stopped = true;
  const d = lineOf(now);
  if (d?.isConnected) stoppedMark(d);
  if (chatKeep() === 'board') save();
}

/** Moves keyboard focus onto a line of the open chat, as when the button that had it has gone. */
export function focusMsg(m: ChatMsg) {
  const d = lineOf(m);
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
  const giveBack = session.board && letGo(session.board.id, chatLog());
  keepFocus(drawChat);
  // once the chat is drawn, since giving files back can draw it again or add a line to it
  giveBack?.();
}

function drawChat() {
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
  paintEdit();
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
  if (m.who === 'me') dropSent(b.id);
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
  if (m.who === 'me') {
    tourOfferGone();
    paintEdit();
  }
  // her lines go above the tour's offer, which stays under what she has said
  list.insertBefore(msgEl(m, acts), list.querySelector(':scope > .mc-offer'));
  list.scrollTop = list.scrollHeight;
  keepEditSeen();
}

/** Shows lines just added to the open board's chat, leaving the lines showing and their buttons as they are. */
export function showAdded(msgs: readonly ChatMsg[]) {
  if (appState.histOpen) {
    appState.histOpen = false;
    return renderChat();
  }
  for (const m of msgs) appendMsg(m);
}
