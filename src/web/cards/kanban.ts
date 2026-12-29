import { partName, partWord } from '../../shared/cardTypes.ts';
import { mintId } from '../../shared/mintId.ts';
import type { CardOf } from '../../shared/model.ts';
import { renderWires } from '../canvas/wires.ts';
import { clamp } from '../core/base.ts';
import { cardsEl } from '../core/dom.ts';
import { layoutAgain, layoutOnSave, remember, save } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { editField } from '../edit/text.ts';
import { boardMenu, type MenuItem, when } from '../features/export.ts';
import { layoutOnRestyle } from '../settings/cardStyleChoice.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { dragsDone } from '../ui/dragLoop.ts';
import {
  CGAP,
  CHEAD,
  CPAD,
  CW,
  collections,
  countBadge,
  drawnHeights,
  KHEAD,
  layoutCollection,
  parentOf,
} from './collection.ts';

type Collection = CardOf<'collection'>;
type Point = { x: number; y: number };
const COLUMN = partName('collection', 'colNames'),
  column = partWord('collection', 'colNames');
// a kanban's column facts, made if they're missing (an older board, or a plain collection turned into one). A column's id
// sits beside its name and moves with it (orderOnBoard.ts).
const columns = (s: Collection) => {
  const names = (s.colNames ??= []);
  if (s.colIds?.length !== names.length) s.colIds = names.map((_, i) => s.colIds?.[i] ?? mintId());
  return { names, limits: (s.colLimit ??= []), ids: s.colIds, colOf: (s.colOf ??= {}) };
};

// ---------- kanban: a collection whose columns have names, counts and (optionally) a limit ----------
export function drawKanban(s: Collection, el: HTMLElement) {
  if (el.querySelector('.kb-h .text[contenteditable="true"]')) return; // typing a column name: leave the box alone, or it loses focus after each letter
  const body = el.querySelector('.card-content');
  const host =
      el.querySelector('.kb-heads') ||
      body?.appendChild(Object.assign(document.createElement('div'), { className: 'kb-heads' })),
    top = s.head === false ? 0 : CHEAD,
    { names, limits, colOf } = columns(s);
  if (!host) return;
  host.innerHTML = names
    .map((nm, k) => {
      const n = s.kids.filter(id => colOf[id] === k).length,
        lim = limits[k] || 0,
        left = CPAD + k * (CW + CGAP),
        laneLeft = left - 6,
        laneTop = top + KHEAD - 4,
        laneW = CW + 12,
        headTop = top + 4,
        over = lim && n > lim ? ' over' : '',
        name = esc(nm),
        badge = countBadge(n, lim);
      return `<i class="kb-lane" style="left:${laneLeft}px;top:${laneTop}px;width:${laneW}px;bottom:8px"></i><div class="kb-h${over}" data-k="${k}" style="left:${left}px;top:${headTop}px;width:${CW}px"><span class="text">${name}</span>${badge}</div>`;
    })
    .join('');
}

function kanbanOp(s: Collection, fn: () => void) {
  remember();
  fn();
  layoutCollection(s);
  renderWires();
  save();
}

// start typing a column's name (a new column comes up like this, with 'New column' selected). Every write reads the
// names again, because each keystroke saves and arrange() then makes a new array
export function renameKanbanCol(s: Collection, k: number, undoStep = true) {
  const el = cardEl(s.id),
    t = el?.querySelector(`.kb-h[data-k="${k}"] .text`);
  if (el && t instanceof HTMLElement) {
    if (undoStep) remember();
    editField(
      el,
      t,
      COLUMN,
      v => {
        columns(s).names[k] = v;
      },
      () => {
        const names = columns(s).names;
        names[k] = names[k] || `${COLUMN} ${k + 1}`;
        layoutCollection(s);
        save();
      },
    );
  }
}

export function kanbanMenu(e: MouseEvent, s: Collection, k: number) {
  const cols = s.cols ?? 1,
    last = cols - 1,
    { names, limits, ids, colOf } = columns(s),
    move = (d: number) =>
      kanbanOp(s, () => {
        const j = k + d,
          swap = <T>(a: T[]) => {
            const x = a[k],
              y = a[j];
            if (x === undefined || y === undefined) return;
            a[k] = y;
            a[j] = x;
          };
        swap(names);
        swap(limits);
        swap(ids);
        for (const id of Object.keys(colOf)) {
          if (colOf[id] === k) colOf[id] = j;
          else if (colOf[id] === j) colOf[id] = k;
        }
      });
  const items: MenuItem[] = [
    { label: `Rename ${column}`, run: () => renameKanbanCol(s, k) },
    ...when(k > 0, [{ label: 'Move left', run: () => move(-1) }]),
    ...when(k < last, [{ label: 'Move right', run: () => move(1) }]),
    {
      label: `Add a ${column} after`,
      run: () =>
        kanbanOp(s, () => {
          s.cols = cols + 1;
          names.splice(k + 1, 0, `New ${column}`);
          limits.splice(k + 1, 0, 0);
          ids.splice(k + 1, 0, mintId());
          for (const [id, at] of Object.entries(colOf)) if (at > k) colOf[id] = at + 1;
          setTimeout(() => renameKanbanCol(s, k + 1, false), 0);
        }),
    },
    '-',
    ...[0, 1, 2, 3, 5, 8].map(n => {
      const name = n ? `Limit ${n}` : 'No limit';
      return {
        label: (limits[k] || 0) === n ? `✓ ${name}` : name,
        run: () =>
          kanbanOp(s, () => {
            limits[k] = n;
          }),
      };
    }),
    ...when(cols > 1, [
      '-',
      {
        label: `Delete ${column}`,
        danger: true,
        run: () =>
          kanbanOp(s, () => {
            const into = k > 0 ? k - 1 : 1; // its cards move to the neighbour
            for (const id of Object.keys(colOf)) if (colOf[id] === k) colOf[id] = into;
            for (const [id, at] of Object.entries(colOf)) if (at > k) colOf[id] = at - 1;
            names.splice(k, 1);
            limits.splice(k, 1);
            ids.splice(k, 1);
            s.cols = cols - 1;
          }),
      },
    ]),
  ];
  boardMenu(e, items);
}

export function layoutAll() {
  if (!session.board) return;
  const sets = collections(),
    heights = drawnHeights(sets);
  sets.forEach(s => {
    layoutCollection(s, heights);
  });
  for (const el of cardsEl.querySelectorAll('.card.inside'))
    if (el instanceof HTMLElement && !parentOf(el.dataset.id ?? '')) el.classList.remove('inside');
}

export function initKanban() {
  layoutOnSave(layoutAll);
  const again = () =>
    layoutAgain(() => {
      layoutAll();
      renderWires();
    });
  // what is held stays under the pointer: the layout waits for the drag to end, as a press that moved nothing saves nothing
  layoutOnRestyle(() => {
    if (appState.drag) void dragsDone().then(again);
    else again();
  });
}

// which collection is under a point (or just to its right: dropping there adds a column)
export function collectionAt(w: Point, skip: Set<string>) {
  for (const s of [...collections()].reverse()) {
    if (skip.has(s.id)) continue;
    if (w.y > s.y && w.y < s.y + s.h + 70) {
      if (w.x > s.x && w.x < s.x + s.w) return { s, side: false };
      if (w.y < s.y + s.h && w.x >= s.x + s.w && w.x < s.x + s.w + 70) return { s, side: true };
    }
  } // a little below the frame adds to the end
  return null;
}

export function dropInto(t: { s: Collection; side: boolean }, ids: string[], w: Point) {
  ids.forEach(id => {
    const from = parentOf(id);
    if (from) {
      from.kids = from.kids.filter(k => k !== id);
      if (from.colOf) delete from.colOf[id];
    }
  });
  const s = t.s,
    { colOf } = columns(s);
  let col: number;
  if (t.side) {
    s.cols = (s.cols || 1) + 1;
    col = s.cols - 1;
  } else col = clamp(Math.floor((w.x - s.x - CPAD) / (CW + CGAP)), 0, (s.cols || 1) - 1);
  // within that column, slot it after the cards that sit above where you let go
  const inCol = s.kids.filter(k => colOf[k] === col),
    above = inCol.filter(k => {
      const c = byId(k);
      return c && c.y + c.h / 2 < w.y;
    });
  const lastAbove = above.at(-1),
    firstIn = inCol[0];
  const at = lastAbove ? s.kids.indexOf(lastAbove) + 1 : firstIn ? s.kids.indexOf(firstIn) : s.kids.length;
  s.kids.splice(at, 0, ...ids);
  for (const id of ids) colOf[id] = col;
}

// the fields of a collection Myra makes: plain with `cols` columns of cards, or a kanban with named columns (ones she did not name become To do, Doing, Done)
export function kanbanFields(o: {
  kanban?: boolean | undefined;
  columns?: string[] | undefined;
  cols?: number | undefined;
}) {
  if (!o.kanban) return { cols: o.cols || 1 };
  const names = (o.columns ?? [])
    .map(c => c.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  const colNames = names.length ? names : ['To do', 'Doing', 'Done'];
  return { kanban: true, cols: colNames.length, colNames, colLimit: [], colOf: {} };
}
// file a card in a kanban's column, by the column's name or number (the first column when it is not one of them)
export function placeInColumn(s: Collection, id: string, column: string | number | undefined) {
  if (!s.kanban) return;
  const { names, colOf } = columns(s),
    wanted = String(column ?? '').toLowerCase(),
    byName = names.findIndex(n => n.toLowerCase() === wanted),
    at = byName >= 0 ? byName : /^\d+$/.test(wanted) ? Number(wanted) : 0;
  colOf[id] = clamp(at, 0, Math.max(0, names.length - 1));
}
