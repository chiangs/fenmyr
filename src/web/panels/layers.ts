import type { Card } from '../../shared/model.ts';
import { allLocked } from '../canvas/lock.ts';
import { applyView } from '../canvas/view.ts';
import { $, cardsEl, stage, world } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { plainWordsOf } from '../richtext/render.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { scriptMotion } from '../ui/motion.ts';
import { initLayerIcons, LICON, layerIcon, layerName, lyText } from './layerNames.ts';

// ---------- layers: every piece on the board, top of the stack first (like Figma). Frames and collections fold open, groups stay together ----------
// key: a card id, or 'g:' and a group id; inCollection: the collection a card sits in, which it can be reordered within
export type LayerNode = {
  key: string;
  kind: 'group' | 'card';
  ids: string[];
  kids: LayerNode[];
  c?: Card;
  inCollection?: string;
};
type LayerRow = { key: string; html: string };
// t: the frame that draws the list; pause: the timer that asks for that frame once typing stops
// rows: the list as drawn, with each row's own markup, and no other copy of it. No rows means the page's rows can't be
// trusted, so the next render rebuilds them all (an empty board is drawn as one row, so it is never taken for this)
// reveal: scroll the selection into view at the next render
export const LY: {
  open: Set<string>;
  t: number;
  pause: ReturnType<typeof setTimeout> | undefined;
  drag: string | null;
  rows: LayerRow[];
  tree: LayerNode[];
  reveal: boolean;
  lastClick: { key: string; t: number } | null;
} = { open: new Set(), t: 0, pause: undefined, drag: null, rows: [], tree: [], reveal: false, lastClick: null };
// the tree: [{ key, ids, kind, c?, kids: [...] }], ordered top of the stack first (collections list their cards in reading order)
function layerTree() {
  const z = new Map<string, number>(),
    zOf = (n: LayerNode) => Math.max(...n.ids.map(i => z.get(i) ?? -1));
  [...cardsEl.children].forEach((el, i) => {
    if (el instanceof HTMLElement && el.dataset.id) z.set(el.dataset.id, i);
  });
  const inCollection = new Set(session.board.cards.flatMap(c => (c.type === 'collection' ? c.kids : []))),
    screens = new Set(session.board.cards.filter(c => c.type === 'screen').map(c => c.id));
  const secs = session.board.cards.filter(c => c.type === 'section').sort((a, b) => a.w * a.h - b.w * b.h),
    secOf = new Map<string, string>();
  session.board.cards.forEach(c => {
    if (inCollection.has(c.id) || (c.onFrame && screens.has(c.onFrame) && c.type !== 'screen')) return;
    const mx = c.x + c.w / 2,
      my = c.y + c.h / 2;
    const s = secs.find(
      s =>
        s.id !== c.id &&
        (c.type !== 'section' || s.w * s.h > c.w * c.h) &&
        mx > s.x &&
        mx < s.x + s.w &&
        my > s.y &&
        my < s.y + s.h,
    );
    if (s) secOf.set(c.id, s.id);
  });
  const nodesFor = (cards: Card[]): LayerNode[] => {
    const groups = new Map<string, LayerNode>(),
      out: LayerNode[] = [];
    cards.forEach(c => {
      if (c.group) {
        let g = groups.get(c.group);
        if (!g) {
          g = { key: `g:${c.group}`, kind: 'group', ids: [], kids: [] };
          groups.set(c.group, g);
          out.push(g);
        }
        g.ids.push(c.id);
        g.kids.push(nodeOf(c));
      } else out.push(nodeOf(c));
    });
    groups.forEach(g => {
      g.kids.sort((a, b) => zOf(b) - zOf(a));
    });
    return out.sort((a, b) => zOf(b) - zOf(a));
  };
  const nodeOf = (c: Card): LayerNode => {
    const n: LayerNode = { key: c.id, kind: 'card', c, ids: [c.id], kids: [] };
    if (c.type === 'section') n.kids = nodesFor(session.board.cards.filter(k => secOf.get(k.id) === c.id)); // like a folder: what's inside sits under it
    if (c.type === 'screen')
      n.kids = nodesFor(
        session.board.cards.filter(
          k => k.id !== c.id && k.type !== 'screen' && k.onFrame === c.id && !inCollection.has(k.id),
        ),
      );
    if (c.type === 'collection')
      n.kids = c.kids
        .map(byId)
        .filter(k => k !== undefined)
        .map(k => ({ key: k.id, kind: 'card', c: k, ids: [k.id], kids: [], inCollection: c.id }));
    return n;
  };
  return nodesFor(
    session.board.cards.filter(
      c => !inCollection.has(c.id) && !secOf.has(c.id) && !(c.onFrame && screens.has(c.onFrame) && c.type !== 'screen'),
    ),
  );
}

// a group goes by its own name, or by the words inside it (a button reads "Get started"), so the list never fills up with "Group, Group, Group"
const groupName = (ids: string[]) => {
  const cs = ids.map(byId).filter(c => c !== undefined);
  if (cs[0]?.gn) return cs[0].gn;
  const t = cs
    .filter(c => ['text', 'bigTitle', 'note'].includes(c.type))
    .map(c => lyText(plainWordsOf(c)))
    .filter(Boolean)[0];
  return t || (cs.some(c => c.type === 'box' && c.img) ? 'Image spot' : 'Group');
};

export const lyAll = (n: LayerNode): string[] => (n.kind === 'group' ? n.ids : [...n.ids, ...n.kids.flatMap(lyAll)]);

// Whether the list can be seen: not minimised, not switched off in Settings, and on a phone, in the sheet that is up.
function listShown() {
  const box = $('layers').closest('.box');
  if (!box) return true;
  if (box.classList.contains('wg-off')) return false;
  if (box.classList.contains('in-sheet')) return box.classList.contains('shown') && $('sheet').classList.contains('on');
  return !box.classList.contains('min');
}

// a rebuild put off because the list was shut, which opening it brings back
let owed = false;

// the list of a board with nothing on it, which is a row with no piece behind it, so that it is drawn once and then left
const EMPTY_ROW: LayerRow = {
  key: '',
  html: '<div class="ly-empty">Nothing on this board yet. Everything you add shows up here.</div>',
};

// whether the page's rows are these rows with some of their markup changed: the same pieces in the same order
const sameRows = (rows: LayerRow[]) =>
  rows.length === LY.rows.length && rows.every((r, i) => r.key === LY.rows[i]?.key);

// swaps the rows whose markup differs for new ones, so the rest of the list is not touched: no style recalculation of
// every row, and no scroll position to put back. False, with nothing changed, when the page's rows are not the ones the
// list last drew, which only a full rebuild puts right.
function replaceRows(list: HTMLElement, rows: LayerRow[]) {
  const els = [...list.querySelectorAll(':scope > .ly')];
  const changed = rows.flatMap((r, i) => (r.html === LY.rows[i]?.html ? [] : [{ r, el: els[i] }]));
  if (
    els.length !== rows.length ||
    changed.some(({ r, el }) => !(el instanceof HTMLElement) || el.dataset.key !== r.key)
  )
    return false;
  changed.forEach(({ r, el }) => {
    el?.insertAdjacentHTML('afterend', r.html);
    el?.remove();
  });
  return true;
}

export function renderLayers() {
  const list = $('layers');
  if (!list || !session.board) return;
  if (list.querySelector('[contenteditable="true"]')) return; // never rebuild under someone renaming
  // the count sits in the title, which a minimised panel still shows
  const count = String(session.board.cards.length || '');
  if ($('layerCount').textContent !== count) $('layerCount').textContent = count;
  // a list nobody can see is rebuilt when it opens, not on every key typed
  owed = !listShown();
  if (owed) return;
  const tree = layerTree();
  // open whatever holds the selection, so a picked piece is always visible in the list
  const walk = (ns: LayerNode[], up: string[]): void =>
    ns.forEach(n => {
      if (n.ids.some(i => session.sel.has(i)) && !(n.kind === 'group' && n.ids.every(i => session.sel.has(i))))
        up.forEach(k => {
          LY.open.add(k);
        });
      walk(n.kids, [...up, n.key]);
    });
  walk(tree, []);
  // one lookup for the whole list: finding each card again in the board's array costs more than the rest of the render
  const cardOf = new Map(session.board.cards.map(c => [c.id, c]));
  const rows: LayerRow[] = [];
  // a row's own markup goes in `rows` ahead of its open children's, which are siblings of it in the list, not inside it
  const row = (n: LayerNode, depth: number): void => {
    const c = n.c,
      kids = n.kids.length,
      open = LY.open.has(n.key),
      ids = lyAll(n),
      hidden = ids.length && ids.every(i => cardOf.get(i)?.hidden),
      locked = allLocked(ids),
      whole = n.kind === 'group' || !c,
      name = esc(whole ? groupName(n.ids) : layerName(c)),
      icon = whole ? (LICON.group ?? '') : layerIcon(c),
      holds = c?.type === 'screen' || c?.type === 'collection' || c?.type === 'section' || n.kind === 'group',
      classes =
        (n.ids.every(i => session.sel.has(i)) ? ' on' : '') +
        (hidden ? ' off' : '') +
        (locked ? ' lk' : '') +
        (holds ? ' parent' : ''),
      key = esc(n.key),
      twisty = (kids ? '' : ' none') + (open ? ' open' : ''),
      twistLabel = open ? 'Close' : 'Open',
      caret = Icon('caret-right'),
      lockTip = locked ? 'Unlock' : 'Lock',
      lockIcon = Icon(locked ? 'lock' : 'unlock'),
      eyeTip = hidden ? 'Show' : 'Hide',
      eyeIcon = Icon(hidden ? 'eye-off' : 'eye'),
      markup = `<div class="ly${classes}" data-key="${key}" draggable="true" style="--d:${depth}">
        <button class="ly-tw${twisty}" tabindex="-1" aria-label="${twistLabel}">${caret}</button>
        <span class="ly-ic">${icon}</span><span class="ly-n">${name}</span>
        <button class="ly-b ly-lock" title="${lockTip}">${lockIcon}</button>
        <button class="ly-b ly-eye" title="${eyeTip}">${eyeIcon}</button>
      </div>`;
    rows.push({ key: n.key, html: markup });
    if (kids && open)
      n.kids.forEach(k => {
        row(k, depth + 1);
      });
  };
  tree.forEach(n => {
    row(n, 0);
  });
  if (!rows.length) rows.push(EMPTY_ROW);
  const same = sameRows(rows);
  // moving a card changes nothing here, and rewriting hundreds of rows costs more than the rest of an edit
  if (!same || rows.some((r, i) => r.html !== LY.rows[i]?.html)) {
    // a title typed in a note changes one row's name, and rewriting all of them to show it costs far more than that row
    if (!same || !replaceRows(list, rows)) {
      const st = list.scrollTop;
      list.innerHTML = rows.map(r => r.html).join('');
      list.scrollTop = st;
    }
    LY.rows = rows;
  }
  LY.tree = tree;
  const on = list.querySelector('.ly.on');
  if (on && LY.reveal) {
    LY.reveal = false;
    const r = on.getBoundingClientRect(),
      lr = list.getBoundingClientRect();
    if (r.top < lr.top || r.bottom > lr.bottom) on.scrollIntoView({ block: 'nearest' });
  }
}

// how long typing must stop before the list follows it: a row's name that changes under every key costs the keys more than
// it tells, and the next key comes within this
const TYPING_PAUSE = 300;

function layersFrame() {
  cancelAnimationFrame(LY.t);
  LY.t = requestAnimationFrame(renderLayers);
}

// while a card is being typed in, each call puts the draw off by the pause, so the list is drawn once typing stops
export const layersSoon = () => {
  clearTimeout(LY.pause);
  if (session.editing) LY.pause = setTimeout(layersFrame, TYPING_PAUSE);
  else layersFrame();
};

export const lyFind = (key: string, ns: LayerNode[] = LY.tree): LayerNode | null => {
  for (const n of ns) {
    if (n.key === key) return n;
    const f = lyFind(key, n.kids);
    if (f) return f;
  }
  return null;
};

export const lyHL = (ids: string[], on: boolean) =>
  ids.forEach(i => {
    cardEl(i)?.classList.toggle('ly-hl', on);
  });

// Myra points it out: a soft pink glow pulses around the piece and she pops up on its corner with a wave, then both fade
export function lyFlash(ids: string[]) {
  const cs = ids.map(byId).filter((c): c is Card => !!c && !c.hidden);
  if (!cs.length) return;
  world.querySelectorAll('.ly-flash').forEach(f => {
    f.remove();
  });
  const pad = 10 / session.view.z,
    x0 = Math.min(...cs.map(c => c.x)) - pad,
    y0 = Math.min(...cs.map(c => c.y)) - pad,
    x1 = Math.max(...cs.map(c => c.x + c.w)) + pad,
    y1 = Math.max(...cs.map(c => c.y + c.h)) + pad;
  const f = document.createElement('div');
  f.className = 'ly-flash';
  f.style.setProperty('--iz', (1 / session.view.z).toFixed(4));
  Object.assign(f.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  f.innerHTML =
    '<i class="lf-ring"></i><i class="lf-ring two"></i><img class="lf-myra" src="stamps/myra-wave.png" alt=""><b class="lf-spark">✦</b>';
  world.appendChild(f);
  setTimeout(() => f.classList.add('out'), 1500);
  setTimeout(() => f.remove(), 1900);
}

export function lyBringIntoView(ids: string[]) {
  const cs = ids.map(byId).filter(c => c !== undefined);
  if (!cs.length) return;
  const r = stage.getBoundingClientRect();
  const x0 = Math.min(...cs.map(c => c.x)),
    y0 = Math.min(...cs.map(c => c.y)),
    x1 = Math.max(...cs.map(c => c.x + c.w)),
    y1 = Math.max(...cs.map(c => c.y + c.h));
  const sx0 = x0 * session.view.z + session.view.x,
    sy0 = y0 * session.view.z + session.view.y,
    sx1 = x1 * session.view.z + session.view.x,
    sy1 = y1 * session.view.z + session.view.y;
  const L = document.body.classList.contains('phone') ? 0 : 270; // the side panels' room (none on a phone)
  if (sx0 > L + 10 && sx1 < r.width - 40 && sy0 > 60 && sy1 < r.height - 100) return; // already on screen
  const tx = L + (r.width - L) / 2 - ((x0 + x1) / 2) * session.view.z,
    ty = r.height / 2 - ((y0 + y1) / 2) * session.view.z,
    fx = session.view.x,
    fy = session.view.y;
  const end = scriptMotion('the view gliding');
  // on the frames' own clock, as glideView is: a frame stamped before the glide began would move the view the wrong way
  let t0: number | undefined;
  const step = (t: number) => {
    t0 ??= t;
    const k = Math.min(1, (t - t0) / 320),
      e = 1 - (1 - k) ** 3;
    session.view.x = fx + (tx - fx) * e;
    session.view.y = fy + (ty - fy) * e;
    applyView();
    // animates in JS: the view's own x and y move, because the board is placed from session.view, so a CSS transform would move the picture and leave the view behind
    if (k < 1) requestAnimationFrame(step);
    else end();
  };
  requestAnimationFrame(step);
}
export function initLayers() {
  initLayerIcons();
  whenSaved(s => {
    if (!s.now && !appState.drag) layersSoon();
  });
  const box = $('layers').closest('.box');
  if (box)
    new MutationObserver(() => {
      if (owed && listShown()) layersSoon();
    }).observe(box, { attributes: true, attributeFilter: ['class'] });
}
