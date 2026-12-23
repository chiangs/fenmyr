import { $ } from '../core/dom.ts';
import { closestTo } from '../ui/dom.ts';
import { PICKER_SEL, pickerOpen } from '../ui/pickers.ts';
import { closeOnOutsidePress } from '../ui/popover.ts';
import { leaveFold, onFold } from '../ui/sideFold.ts';

// Each column of widgets folds into a rail of buttons where it stands: either one when the person folds that side
// (src/web/ui/rails.ts), and the left one always on a prototype board. A button opens its widget beside its rail as a
// popup, one at a time across both rails. style.css decides when a rail shows; this only says which widget is open. The widgets
// stay in their column, so their minimised state is untouched and the column comes back as it was.
let open: string | null = null;

// a dialog over a widget is its own to answer, but the toolbar's pickers are dialogs too and stay drawn, closed, with their
// opacity at 1, so they are left out by name: the Pieces panel wears the same class and is not one of them
const DIALOGS = `[role="dialog"]:not(${PICKER_SEL})`;

const rails = () => [$('rail'), $('railR')];
const widget = (k: string) => (k === 'tray' ? $('tray') : document.querySelector(`.side > .box[data-box="${k}"]`));

/** A widget's one button, in whichever rail its column has (applyLayout in src/web/settings/widgets.ts puts it there). */
export const railButton = (k: string) => document.querySelector<HTMLElement>(`.rail [data-rail="${k}"]`);

const mark = (k: string, on: boolean) => {
  const w = widget(k);
  if (on && w instanceof HTMLElement) leaveFold(w);
  w?.classList.toggle('rail-pop', on);
  railButton(k)?.setAttribute('aria-expanded', String(on));
};

/** Closes the widget open from the rail, if any, and with `refocus` puts the focus back on its button. */
export function closeRail(refocus = false) {
  if (open === null) return;
  const k = open;
  open = null;
  mark(k, false);
  if (refocus) railButton(k)?.focus();
}

function toggle(k: string) {
  const was = open;
  closeRail();
  if (was === k) return;
  open = k;
  mark(k, true);
}

// the percentage and the count, copied from the zoom widget and Unsorted as they change
function mirror() {
  const zoom = $('railZoom'),
    pct = $('zoom').textContent;
  zoom.textContent = pct;
  zoom.ariaLabel = `Zoom ${pct}`;
  const count = $('trayCount').textContent ?? '',
    badge = $('railCount');
  badge.textContent = count;
  badge.hidden = !Number(count);
}

export function initRail() {
  for (const rail of rails())
    rail.addEventListener('click', e => {
      const k = closestTo(e.target, '[data-rail]', HTMLElement)?.dataset.rail;
      if (!k) return;
      // Zoom has no panel to open: its button opens the zoom menu (src/web/panels/zoomMenu.ts) in place of what was open
      if (k === 'zoom') closeRail();
      else toggle(k);
    });
  // the menus, the colour popover, Settings and the dialogs a widget opens are its own, so a press in them keeps it open.
  // A press in the other side's open column is outside, so the rails and the popup are named and not the columns
  closeOnOutsidePress(
    `.rail, .rail-pop, .row-menu, .cpop, #settings, ${DIALOGS}`,
    () => open !== null,
    () => closeRail(),
  );
  // on the document, so a menu the window's own listener closed with this Escape keeps the widget open
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape' || open === null || closestTo(e.target, 'input, textarea, [contenteditable="true"]'))
        return;
      // the colour popover, Settings, a picker open from the toolbar or a dialog over it takes this Escape for itself
      if ($('cpop').classList.contains('on') || $('settings').classList.contains('on') || pickerOpen()) return;
      if (
        [...document.querySelectorAll(DIALOGS)].some(d =>
          d.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
      )
        return;
      e.stopPropagation();
      closeRail(true);
    },
    true,
  );
  // a rail hides when its column is opened again, its last button goes or a prototype's pane folds, and what was open from
  // it closes with it
  const closeHidden = () => {
    if (open !== null && !railButton(open)?.closest('.rail')?.checkVisibility()) closeRail();
  };
  const hides = new ResizeObserver(closeHidden);
  for (const rail of rails()) hides.observe(rail);
  onFold(closeHidden);
  new MutationObserver(mirror).observe($('zoom'), { childList: true, characterData: true, subtree: true });
  new MutationObserver(mirror).observe($('trayCount'), { childList: true, characterData: true, subtree: true });
  mirror();
}
