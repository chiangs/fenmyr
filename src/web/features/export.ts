import type { Card, CardOf } from '../../shared/model.ts';
import { allLocked, lockSet, toggleLock } from '../canvas/lock.ts';
import { renderCard, TILTS } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { applyView } from '../canvas/view.ts';
import { renderWires } from '../canvas/wires.ts';
import { imageMenu } from '../cards/imageActions.ts';
import { offerFill, spotsIn } from '../cards/imageFill.ts';
import { kanbanMenu } from '../cards/kanban.ts';
import { copyOf, tilt, uid } from '../core/base.ts';
import { $, boardLayers, stage } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { endEdit } from '../edit/editing.ts';
import { exportZip } from '../library/zipExport.ts';
import { DL } from '../myra/chat.ts';
import { removeSelected } from '../myra/helpers.ts';
import { chirp, say } from '../myra/say.ts';
import { calledAs } from '../richtext/render.ts';
import { selCards } from '../selbar/selected.ts';
import { applyColors } from '../settings/colors.ts';
import { addCard } from '../tools/penEdit.ts';
import { placing, stopPlacing } from '../tools/place.ts';
import { covered } from '../ui/cover.ts';
import { cardEl, closestTo } from '../ui/dom.ts';
import { menuKeys } from '../ui/menuKeys.ts';
import { tintPicker } from '../ui/palette.ts';
import { pickerOpen } from '../ui/pickers.ts';
import { keepOnScreen, removeOnOutsidePress } from '../ui/popover.ts';
import { openVaultPicker } from '../vault/ask.ts';
import { editVaultAccess } from '../vault/vaults.ts';
import { allStrokes, renameSection, wrapSelection } from '../wireframe/sections.ts';
import { groupSel, restack } from '../wireframe/stack.ts';
import { groupOf, onScreen, removeSection } from '../wireframe/tilt.ts';
import { saveWithDialog } from './templates.ts';

// ---------- export: right-click a card (or the empty board) to save it as an image or PDF ----------
const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

async function exportCards(cs: Card[], name: string, pdf: boolean) {
  if (!cs.length) return say('Nothing to export yet ✦', 2500);
  if (Fenmyr.web) return say('Saving images and PDFs works in the desktop app ✦', 0, DL);
  const all = new Set(cs);
  cs.forEach(c => {
    if (c.type === 'collection')
      for (const k of c.kids) {
        const kid = byId(k);
        if (kid) all.add(kid);
      }
    if (c.type === 'screen')
      onScreen(c).forEach(k => {
        all.add(k);
      });
  });
  const list = [...all],
    x0 = Math.min(...list.map(c => c.x)) - 24,
    y0 = Math.min(...list.map(c => c.y)) - 40,
    x1 = Math.max(...list.map(c => c.x + c.w)) + 24,
    y1 = Math.max(...list.map(c => c.y + c.h)) + 24;
  const keep = { ...session.view },
    keepSel = [...session.sel],
    r = stage.getBoundingClientRect(),
    bw = x1 - x0,
    bh = y1 - y0;
  selectOnly([]);
  session.selWire = null;
  endEdit();
  renderWires();
  document.body.classList.add('exporting');
  const z = Math.min((r.width - 60) / bw, (r.height - 60) / bh, 2);
  session.view = { x: (r.width - bw * z) / 2 - x0 * z, y: (r.height - bh * z) / 2 - y0 * z, z };
  applyView();
  await nextFrame();
  await new Promise(res => setTimeout(res, 150));
  try {
    const saved = await Fenmyr.exportRect({
      x: r.left + (r.width - bw * z) / 2,
      y: r.top + (r.height - bh * z) / 2,
      w: bw * z,
      h: bh * z,
      name,
      pdf,
      scale: Math.min(4, 2 / Math.min(z, 1)),
    });
    if (saved) chirp(`Saved “${saved}” ✦`, 3500);
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), 4000);
  } finally {
    document.body.classList.remove('exporting');
    session.view = keep;
    applyView();
    selectOnly(keepSel);
  }
}

// '-' draws a divider; a label may hold markup (a tick, an icon)
export type MenuItem =
  '-' | { label: string; run: () => unknown; danger?: boolean; disabled?: boolean; checked?: boolean };
// menu items that only show sometimes
export const when = (on: boolean, items: MenuItem[]) => (on ? items : []);
/** A menu at the pointer, or at `e`'s place. Given the `opener` that opened it, a second press on that button closes it
 *  (popover.ts); a menu with none closes as it always did. */
export function boardMenu(e: { clientX: number; clientY: number }, items: MenuItem[], opener?: Element) {
  $('rowMenu')?.remove();
  const m = document.createElement('div');
  m.id = 'rowMenu';
  m.className = 'row-menu';
  m.style.left = `${e.clientX}px`;
  m.style.top = `${e.clientY}px`;
  m.innerHTML = items
    .map((it, i) => {
      if (it === '-') return '<span class="rm-sep" role="separator"></span>';
      const cls = it.danger ? 'danger' : '',
        off = it.disabled ? ' disabled' : '',
        role = it.checked ? ' role="menuitemcheckbox" aria-checked="true"' : ' role="menuitem"';
      return `<button data-i="${i}" class="${cls}"${role}${off}>${it.label}</button>`;
    })
    .join('');
  document.body.appendChild(m);
  keepOnScreen(m);
  m.onclick = ev => {
    const b = closestTo(ev.target, '[data-i]');
    if (!b) return;
    m.remove();
    const it = items[Number(b.dataset.i)];
    if (it && it !== '-' && !it.disabled) it.run();
  };
  removeOnOutsidePress(m, opener);
  menuKeys(m);
}

const KIND_NAMES: Record<string, string> = { image: 'Image', stamp: 'Stamp', shape: 'Shape' };
export const cardName = (cs: Card[]) => {
  const one = cs.length === 1 ? cs[0] : undefined,
    name = one ? calledAs(one) || KIND_NAMES[one.type] || 'Card' : `${session.board.name} – ${cs.length} cards`;
  return name.slice(0, 60).trim() || 'Card';
};
export function initContextMenus() {
  const onMenu = (e: MouseEvent) => {
    if (covered()) return; // the browser sends this itself for Shift+F10 on a card that kept the focus
    // holding something (a sticker, a note to place, a shape) or a picker is open: a right-click just puts it down, like Esc
    if (placing || pickerOpen()) {
      e.preventDefault();
      stopPlacing();
      return;
    }
    if (closestTo(e.target, '.tools, .dock, .selbar, .modebar, .side, .tray, .top, .home, .docview, .cpop, .settings'))
      return;
    e.preventDefault();
    // the pointer may be captured, so look at what's really under it
    const under = document.elementFromPoint(e.clientX, e.clientY);
    let el = closestTo(under, '.card', HTMLElement);
    // things are selected and you right-click empty board: the menu is still about what you selected (click empty board first to get the board's own menu)
    const firstSel = [...session.sel][0];
    if (!el && firstSel) el = cardEl(firstSel);
    const kh = el ? closestTo(under, '.kb-h') : null,
      ks = kh && el ? byId(el.dataset.id ?? '') : undefined;
    if (kh && ks?.type === 'collection' && ks.kanban) {
      selectOnly([ks.id]);
      return kanbanMenu(e, ks, Number(kh.dataset.k));
    }
    if (el) {
      const id = el.dataset.id ?? '';
      if (!session.sel.has(id)) selectOnly(groupOf(id));
      const cs = selCards(), // like a click: a grouped piece means its group, unless you picked the piece
        first = cs[0],
        sections = cs.filter(c => c.type === 'section'),
        spots = spotsIn(cs),
        oneSection = cs.length === 1 && first?.type === 'section' ? first : undefined,
        collections = cs.filter((c): c is CardOf<'collection'> => c.type === 'collection'),
        countable = collections.filter(c => c.head !== false),
        counting = countable.length > 0 && countable.every(c => c.count),
        wrapLabel = allStrokes(cs) ? 'Name sketch  ⌥⌘G' : 'Create section  ⌥⌘G',
        locking = lockSet(cs.map(c => c.id)), // a piece of a group takes the group
        lockLabel = allLocked(locking) ? 'Unlock  ⇧⌘L' : 'Lock  ⇧⌘L';
      boardMenu(e, [
        ...(cs.length === 1 && first?.type === 'image' ? imageMenu(first, cardName(cs)) : []),
        ...when(cs.length > 1 && !cs.every(c => c.group && c.group === first?.group), [
          {
            label: 'Group  ⌘G',
            run: () => {
              remember();
              groupSel(true);
            },
          },
        ]),
        ...when(
          cs.some(c => c.group),
          [
            {
              label: 'Ungroup  ⇧⌘G',
              run: () => {
                remember();
                groupSel(false);
              },
            },
          ],
        ),
        ...when(!oneSection, [{ label: wrapLabel, run: () => wrapSelection(cs) }]),
        ...(oneSection ? [{ label: 'Rename section', run: () => renameSection(oneSection) }] : []),
        ...when(sections.length > 0, [
          {
            label: 'Remove section',
            disabled: allLocked(sections.map(c => c.id)),
            run: () => removeSection(sections),
          },
        ]),
        ...when(collections.length > 0, [
          {
            label: counting ? 'Hide count' : 'Show count',
            disabled: countable.length === 0, // a count lives in the header
            run: () => {
              remember();
              for (const c of countable) {
                c.count = !counting;
                renderCard(c);
              }
              selectOnly(cs.map(c => c.id));
              $('selbar').dataset.key = '';
              save();
            },
          },
        ]),
        ...when(
          cs.some(c => TILTS(c) && !c.locked && Math.round(c.type === 'stamp' && !c.tilted ? 0 : c.r || 0)),
          [
            {
              label: cs.length > 1 ? 'Reset tilts' : 'Reset tilt',
              run: () => {
                remember();
                cs.filter(c => TILTS(c) && !c.locked).forEach(c => {
                  c.r = 0;
                  c.tilted = true;
                  renderCard(c);
                });
                selectOnly(cs.map(c => c.id));
                $('selbar').dataset.key = '';
                save();
              },
            },
          ],
        ),
        { label: 'Bring to front  ⇧⌘]', run: () => restack('front') },
        { label: 'Bring forward  ⌘]', run: () => restack('forward') },
        { label: 'Send backward  ⌘[', run: () => restack('backward') },
        { label: 'Send to back  ⇧⌘[', run: () => restack('back') },
        { label: lockLabel, run: () => toggleLock(locking) },
        '-',
        { label: 'Save as template', run: () => saveWithDialog(cs.map(c => c.id)) },
        { label: 'Export as image', run: () => exportCards(cs, cardName(cs), false) },
        { label: 'Export as PDF', run: () => exportCards(cs, cardName(cs), true) },
        ...when(spots.length > 0, [
          {
            label: `Fill ${spots.length} image spot${spots.length > 1 ? 's' : ''}…`,
            run: () => offerFill(spots),
          },
        ]),
        '-',
        {
          label: 'Duplicate',
          run: () => {
            const gm: Record<string, string> = {},
              copies = cs
                .filter(c => c.type !== 'collection')
                .map(c => ({ ...copyOf(c), id: uid(), r: tilt(), x: c.x + 30, y: c.y + 30 }));
            copies.forEach(c => {
              if (c.group) c.group = gm[c.group] ??= uid();
            });
            copies.forEach(c => {
              addCard(c);
            });
            selectOnly(copies.map(c => c.id));
          },
        },
        { label: 'Delete', danger: true, disabled: allLocked(cs.map(c => c.id)), run: () => removeSelected() },
      ]);
    } else
      boardMenu(e, [
        { label: 'Background colour…', run: () => tintPicker('bg', { x: e.clientX + 12, y: e.clientY - 40 }, true) },
        ...when(!!session.board.bg, [
          {
            label: 'Use the default background',
            run: () => {
              delete session.board.bg;
              save();
              applyColors();
            },
          },
        ]),
        '-',
        { label: 'Save board as template', run: () => saveWithDialog(null) },
        ...when(Fenmyr.native, [
          { label: 'Add a note from a vault…', run: openVaultPicker },
          { label: 'Vault access for this board…', run: () => editVaultAccess('board', session.board) },
        ]),
        { label: 'Export board as image', run: () => exportCards(session.board.cards, session.board.name, false) },
        { label: 'Export board as PDF', run: () => exportCards(session.board.cards, session.board.name, true) },
        { label: 'Export as zip…', run: () => exportZip('board', session.board.id) },
      ]);
  };
  for (const el of boardLayers) el.addEventListener('contextmenu', onMenu);
}
