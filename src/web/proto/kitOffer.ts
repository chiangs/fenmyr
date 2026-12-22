import type { Board } from '../../shared/model.ts';
import type { KitState } from '../../shared/ops.ts';
import { messageOf } from '../core/base.ts';
import { noteStatus } from '../myra/status.ts';
import { afterRepoRead } from '../repo/states.ts';
import { closestTo, esc } from '../ui/dom.ts';

// The offer under a process prototype's preview bar to bring its copy of the process kit up to the app's. The kit was
// copied into the prototype when it was made, so a newer engine reaches it only when its owner says so, since the figures
// it shows may change. A kit file changed and not committed holds the offer back until it is, as the update would write
// over it. What each prototype's kit was last read as is kept, so a preview drawn again shows it at once, with no flash.
type Where = { root: string; dir: string; box: HTMLElement; refresh: () => void };

const TIP =
  'Bring this prototype’s process engine up to date. Its flow and controls stay as they are, and nothing is committed';
const UPDATE = `<button class="pv-btn hot" data-kit="update" data-tip="${TIP}">Update</button>`;
const SHOWN = 3;

const known = new Map<string, KitState>();
let where: Where | null = null;
let reads = 0;
let updating = false;
let listening = false;

const keyOf = (w: Where) => `${w.root}\n${w.dir}`;
const offered = (s: KitState | undefined) => s?.kind === 'older' || s?.kind === 'changed' || s?.kind === 'uncommitted';

// the files, the first few by name and how many more
function named(files: string[]) {
  const first = files.slice(0, SHOWN),
    more = files.length - first.length;
  const list = more ? [...first, `${more} more`] : first;
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : (list[0] ?? '');
}

function wordsOf(s: KitState | undefined): string {
  switch (s?.kind) {
    case 'older':
      return 'A newer process engine is ready. Its figures may change.';
    case 'changed': {
      const files = named(s.files),
        have = s.files.length === 1 ? 'has' : 'have';
      return `A newer process engine is ready, but ${files} ${have} changes that aren’t committed. Commit or undo them to update.`;
    }
    case 'uncommitted':
      return 'A newer process engine is ready. Commit this prototype first, so the update can be undone.';
    case 'none':
    case 'current':
    case 'newer':
    case undefined:
      return '';
    default:
      return s satisfies never;
  }
}

function paint(w: Where) {
  const s = known.get(keyOf(w)),
    words = esc(wordsOf(s)),
    button = s?.kind === 'older' ? UPDATE : '';
  const html = words ? `<span>${words}</span>${button}` : '';
  // drawn again only when it says something else, so a button being pressed is never swapped under the pointer
  if (w.box.dataset.drawn === html) return;
  w.box.dataset.drawn = html;
  w.box.innerHTML = html;
  w.box.hidden = !html;
}

async function read(w: Where) {
  const turn = ++reads;
  const s = await Fenmyr.protoKitState({ root: w.root, dir: w.dir }).catch(() => null);
  if (turn !== reads || where !== w || !s) return;
  known.set(keyOf(w), s);
  paint(w);
}

async function update(w: Where, button: HTMLButtonElement) {
  if (updating) return;
  updating = true;
  button.disabled = true;
  button.textContent = 'Updating…';
  try {
    await Fenmyr.protoKitUpdate({ root: w.root, dir: w.dir });
    noteStatus('Process engine updated. The change is in the git bar.');
    // what Refresh does: the preview runs the new code, and the code pane and the git bar show the files
    w.refresh();
  } catch (e) {
    noteStatus(messageOf(e));
  }
  await read(w);
  updating = false;
  button.disabled = false;
  button.textContent = 'Update';
}

/** Puts the offer under the bar a process prototype's preview has just drawn, as it was last known, and reads it again. */
export function wireKitOffer(el: HTMLElement, b: Board, root: string) {
  where = null;
  if (b.kind !== 'prototype' || b.proto.kind !== 'process') return;
  const box = document.createElement('div'),
    refresh = el.querySelector<HTMLButtonElement>('[data-pv="refresh"]');
  box.className = 'pv-kit';
  box.hidden = true;
  el.querySelector('.pv-bar')?.after(box);
  const w: Where = { root, dir: b.proto.dir, box, refresh: () => refresh?.click() };
  where = w;
  paint(w);
  box.onclick = e => {
    const button = closestTo(e.target, '[data-kit="update"]');
    if (button instanceof HTMLButtonElement) void update(w, button);
  };
  // Refresh reads the files again everywhere, and this is one of them
  refresh?.addEventListener('click', () => {
    if (!updating) void read(w);
  });
  // files change outside Fenmyr, and a commit in the git bar can let an update go ahead
  if (!listening) {
    listening = true;
    addEventListener('focus', () => {
      if (where && !updating) void read(where);
    });
    afterRepoRead(r => {
      if (where?.root === r && !updating && offered(known.get(keyOf(where)))) void read(where);
    });
  }
  void read(w);
}
