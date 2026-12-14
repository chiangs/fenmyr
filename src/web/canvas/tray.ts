import { calledBy, mainWords } from '../../shared/cardTypes.ts';
import type { BoardLists } from '../../shared/changes.ts';
import type { Card } from '../../shared/model.ts';
import { $, stage } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';
import { chirp } from '../myra/say.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { renderCard } from './render.ts';
import { renderWires } from './wires.ts';

type Point = { x: number; y: number };

// how many cards Unsorted held when it was last drawn, and for which board
let drawn: { board: string; n: number } | null = null;

// the words a card shows in Unsorted: its own words, else what it is called by, else a link's address
function trayWords(c: Card) {
  return mainWords(c) || calledBy(c) || (c.type === 'link' ? c.url : '');
}

export function renderTray() {
  if (window.__phone?.on) setTimeout(window.__phone.count);
  const { id, tray } = session.board,
    landed = drawn?.board === id && tray.length > drawn.n,
    off = settings.wTray === false,
    atHome = stage.classList.contains('at-home');
  // Unsorted is out of sight on Home, or turned off in Settings: still say when something lands there, with a way to see
  // it where a press can show it
  const show = {
    label: 'Show Unsorted',
    run: () => {
      settings.wTray = true;
      applySettings();
    },
  };
  if (landed && (off || atHome)) chirp('Saved to Unsorted ✦', 4000, atHome ? [] : [show]);
  drawn = { board: id, n: tray.length };
  const list = $('trayList');
  list.innerHTML = '';
  $('trayCount').textContent = String(session.board.tray.length);
  session.board.tray.forEach(c => {
    const d = document.createElement('div');
    d.className = 'tray-item';
    d.dataset.id = c.id;
    d.style.setProperty('--tilt', `${(c.r ?? 0) / 2}deg`);
    const src = c.type === 'image' ? esc(c.src) : '';
    d.innerHTML = c.type === 'image' ? `<img src="${src}">` : esc(trayWords(c));
    list.appendChild(d);
  });
}

// Unsorted keeps ideas simple: every card is its own item. But cards that were joined by connectors when they went in stay tied (c.tie, and their
// connectors wait in board.trayWires), so pulling one back out brings the others with it, laid out as they were, reconnected
export function sendToTray(cards: Card[]) {
  const ids = new Set(cards.map(c => c.id)),
    joined = session.board.wires.filter(l => ids.has(l.a) && ids.has(l.b)),
    up = new Map(cards.map(c => [c.id, c.id]));
  const root = (start: string) => {
    let id = start;
    for (let next = up.get(id); next !== undefined && next !== id; next = up.get(id)) id = next;
    return id;
  };
  joined.forEach(l => {
    up.set(root(l.a), root(l.b));
  });
  const size: Record<string, number> = {};
  cards.forEach(c => {
    const r = root(c.id);
    size[r] = (size[r] || 0) + 1;
  });
  cards.forEach(c => {
    const r = root(c.id);
    if ((size[r] ?? 0) > 1) c.tie = r;
    else delete c.tie;
  });
  session.board.trayWires = [...(session.board.trayWires || []), ...joined];
  session.board.cards = session.board.cards.filter(c => !ids.has(c.id));
  session.board.wires = session.board.wires.filter(l => !ids.has(l.a) && !ids.has(l.b));
  cards.forEach(c => {
    session.board.tray.unshift(c);
    cardEl(c.id)?.remove();
  });
}

// back onto the board with c's top-left at `at`; the rest of its group follows. Returns everything that came out.
export function pullFromTray(b: BoardLists, c: Card, at: Point) {
  const members = c.tie ? b.tray.filter(m => m.tie === c.tie) : [c];
  if (!members.includes(c)) members.push(c);
  const dx = at.x - c.x,
    dy = at.y - c.y,
    ids = new Set(members.map(m => m.id));
  members.forEach(m => {
    if (m === c) {
      m.x = at.x;
      m.y = at.y;
    } else {
      m.x += dx;
      m.y += dy;
    }
  });
  const back = (b.trayWires || []).filter(l => ids.has(l.a) && ids.has(l.b));
  b.trayWires = (b.trayWires || []).filter(l => !back.includes(l));
  b.wires.push(...back);
  b.tray = b.tray.filter(m => !ids.has(m.id));
  members.forEach(m => {
    delete m.tie;
    b.cards.push(m);
  });
  return members;
}

export function takeFromTray(c: Card, at: Point) {
  const members = pullFromTray(session.board, c, at);
  members.forEach(m => {
    renderCard(m, true);
  });
  save();
  renderWires();
  return members;
}
