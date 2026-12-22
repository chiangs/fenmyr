import { $ } from '../core/dom.ts';
import { closestTo } from '../ui/dom.ts';
import { closeOnOutsidePress } from '../ui/popover.ts';

// In a raised look the column of widgets folds into a rail of buttons beside the board, on a prototype board and on any
// other board the person folds (src/web/ui/rails.ts), and each button opens its widget beside the rail as a popup, one
// at a time. style.css decides when the rail shows; this only says which widget is open. The widgets stay in the
// column, so their minimised state is untouched and the column comes back as it was.
let open: string | null = null;

const widget = (k: string) => (k === 'tray' ? $('tray') : document.querySelector(`#side > .box[data-box="${k}"]`));
const button = (k: string) => $('rail').querySelector<HTMLElement>(`[data-rail="${k}"]`);

const mark = (k: string, on: boolean) => {
  widget(k)?.classList.toggle('rail-pop', on);
  const b = button(k);
  b?.classList.toggle('on', on);
  b?.setAttribute('aria-expanded', String(on));
};

/** Closes the widget open from the rail, if any, and with `refocus` puts the focus back on its button. */
export function closeRail(refocus = false) {
  if (open === null) return;
  const k = open;
  open = null;
  mark(k, false);
  if (refocus) button(k)?.focus();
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
  const rail = $('rail');
  rail.addEventListener('click', e => {
    const k = closestTo(e.target, '[data-rail]', HTMLElement)?.dataset.rail;
    if (!k) return;
    // Zoom has no panel to open: its button opens the zoom menu (src/web/panels/zoomMenu.ts) in place of what was open
    if (k === 'zoom') closeRail();
    else toggle(k);
  });
  // the menus, the colour popover, Settings and the dialogs a widget opens are its own, so a press in them keeps it open
  closeOnOutsidePress(
    '#side, .row-menu, .cpop, #settings, [role="dialog"]',
    () => open !== null,
    () => closeRail(),
  );
  // on the document, so a menu the window's own listener closed with this Escape keeps the widget open
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape' || open === null || closestTo(e.target, 'input, textarea, [contenteditable="true"]'))
        return;
      // the colour popover, Settings or a dialog over it takes this Escape for itself
      if ($('cpop').classList.contains('on') || $('settings').classList.contains('on')) return;
      if (
        [...document.querySelectorAll('[role="dialog"]')].some(d =>
          d.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
      )
        return;
      e.stopPropagation();
      closeRail(true);
    },
    true,
  );
  // the rail hides when the column is opened again, the look stops being raised or a prototype's pane folds, and what was
  // open from it closes with it
  new ResizeObserver(() => {
    if (!rail.checkVisibility()) closeRail();
  }).observe(rail);
  new MutationObserver(mirror).observe($('zoom'), { childList: true, characterData: true, subtree: true });
  new MutationObserver(mirror).observe($('trayCount'), { childList: true, characterData: true, subtree: true });
  mirror();
}
