import type { Card } from '../../shared/model.ts';
import { folderName } from '../../shared/repos.ts';
import { COLORS } from '../core/base.ts';
import { session } from '../core/state.ts';
import { child } from '../ui/dom.ts';
import { FBTN_OF } from './sidebarRows.ts';

export const miniCache = new Map<string, Promise<string>>();

// one card on a board's thumbnail: a title is a dark bar, anything else a block in its colour
function miniBlock(c: Card, fill: string | undefined) {
  if (c.type === 'bigTitle') {
    const y = c.y + c.h * 0.25,
      w = Math.min(c.w, 260),
      h = c.h * 0.5;
    return `<rect x="${c.x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#3b342d" opacity=".75"/>`;
  }
  const r = c.r || 0,
    cx = c.x + c.w / 2,
    cy = c.y + c.h / 2;
  return `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="14" fill="${fill}" stroke="rgba(120,80,120,.12)" stroke-width="3" transform="rotate(${r} ${cx} ${cy})"/>`;
}

export async function mini(id: string): Promise<string> {
  // a tiny map of the board: every card as a little colored block
  if (!miniCache.has(id))
    miniCache.set(
      id,
      // the open board is drawn as the person sees it: disk can lag it by an unsaved edit, or by a title's width
      // measured after the last save
      (session.board?.id === id ? Promise.resolve(session.board) : Fenmyr.load(id)).then(b => {
        const cs = b?.cards || [];
        if (!cs.length) return '';
        const x0 = Math.min(...cs.map(c => c.x)),
          y0 = Math.min(...cs.map(c => c.y)),
          x1 = Math.max(...cs.map(c => c.x + c.w)),
          y1 = Math.max(...cs.map(c => c.y + c.h));
        const fill = (c: Card) =>
          c.type === 'colour'
            ? c.hex
            : c.type === 'image'
              ? '#d9cfe0'
              : c.type === 'bigTitle'
                ? 'transparent'
                : (c.color && COLORS[c.color]) || '#fff';
        const vx = x0 - 40,
          vy = y0 - 40,
          vw = x1 - x0 + 80,
          vh = y1 - y0 + 80,
          blocks = cs.map(c => miniBlock(c, fill(c))).join('');
        return `<svg viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet">${blocks}</svg>`;
      }),
    );
  return miniCache.get(id) ?? '';
}

export function tile(
  kind: string,
  obj: { id: string; name: string },
  sub: string,
  onOpen: () => void,
  btns: [string, string, string][] = [],
) {
  const t = document.createElement('div');
  t.className = `tile ${kind}`;
  t.style.rotate = `${(((obj.id.charCodeAt(0) + obj.id.charCodeAt(1)) % 5) - 2) * 0.6}deg`;
  const buttons = btns
    .map(([a, tt, s]) => {
      const icon = FBTN_OF(a) || s;
      return `<button class="f-btn" data-a="${a}" data-tip="${tt}" aria-label="${tt}">${icon}</button>`;
    })
    .join('');
  t.innerHTML = `<div class="tile-art"></div><div class="tile-meta"><b></b><small>${sub}</small>${buttons}</div>`;
  child(t, '.tile-meta b').textContent = obj.name;
  t.onclick = e => {
    if ((e.target instanceof Element && e.target.closest('.f-btn')) || child(t, '.tile-meta b').isContentEditable)
      return;
    onOpen();
  };
  return t;
}

/** Puts a mark on the line of a card's name, right after it. */
export function afterName(t: HTMLElement, mark: HTMLElement) {
  const name = child(t, '.tile-meta b');
  if (!name.parentElement?.matches('.tile-name')) {
    const row = document.createElement('span');
    row.className = 'tile-name';
    name.replaceWith(row);
    row.append(name);
  }
  name.after(mark);
}

/** The sign after a project's name that it has a repo. It says nothing about what waits there, as the sidebar's does. */
export function markLinked(t: HTMLElement, root: string) {
  const sign = document.createElement('span');
  sign.className = 'tile-repo';
  sign.dataset.tip = `Linked to the repo ${folderName(root)}`;
  sign.setAttribute('role', 'img');
  sign.setAttribute('aria-label', sign.dataset.tip);
  sign.innerHTML = Icon('git-branch', { size: 13 });
  afterName(t, sign);
}

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The line under the title of a level with nothing in it, which says how to fill it: the tile below, and the command that
// does the same. A prototyping folder has no command of its own, since /board there opens the same form.
export const EMPTY_LINE = {
  projects: 'No projects yet. Choose New project to start one, or type /project in Myra’s chat.',
  folders: 'No folders yet. Choose New folder to add one, or type /folder in Myra’s chat.',
  boards: 'No boards yet. Choose New board to add one, or type /board in Myra’s chat.',
  prototypes: 'No prototypes yet. Choose New prototype to start one.',
};

export const ago = (t: number) => {
  const s = Date.now() / 1000 - t,
    m = s / 60,
    h = m / 60,
    d = h / 24;
  return s < 90
    ? 'just now'
    : m < 60
      ? `${Math.round(m)}m ago`
      : h < 24
        ? `${Math.round(h)}h ago`
        : `${Math.round(d)}d ago`;
};
