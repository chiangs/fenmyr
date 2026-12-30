// The theme picker in Settings and in setup: a row of tiles for light and one for dark, each a radio with a small picture of
// the theme over its name. Settings shows every theme, setup the few that fit its step. The tiles are drawn once in each
// place; after that only which one is selected changes, and the attributes that say how the pictures' cards, panel and grid
// are drawn. Choosing goes through the same data-seg handler as every other choice, so the setting is saved and the page
// restyled with no reload.
import { $ } from '../core/dom.ts';
import { htmlIn, oneIn } from '../ui/dom.ts';
import { caelestiaFor, themeFor } from './activeTheme.ts';
import { lookPreview } from './lookPreview.ts';
import { PANELS, settings } from './settings.ts';
import { type Mode, THEMES, type Theme, themeName, themeOf } from './themes.ts';

// the themes setup offers: a tile for every theme would not fit its step in a small window
export const SETUP_THEMES: readonly string[] = ['default', 'fog', 'midsummer', 'clear', 'polar-night', 'lantern'];

function rowOf(t: Theme) {
  const id = themeName(t),
    accessible = t.target === 'aaa',
    label = accessible ? `${t.name}, accessible` : t.name,
    sub = accessible ? '<small>Accessible</small>' : '',
    picture = lookPreview(t),
    inside = `${picture}<span class="tp-name">${t.name}${sub}</span>`;
  return `<button type="button" class="tp-row" role="radio" data-v="${id}" aria-label="${label}">${inside}</button>`;
}

const groupOf = (picker: HTMLElement, mode: Mode) =>
  oneIn(picker, `[data-seg="${mode === 'dark' ? 'darkTheme' : 'lightTheme'}"]`);

// the arrow keys move between the tiles of a group, and a tile takes the choice as it takes the focus; the arrow stops
// here, so it doesn't also turn setup's page or the tour's
function moveWithArrows(group: HTMLElement) {
  group.onkeydown = e => {
    const step =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const rows = htmlIn(group, '.tp-row'),
      here = rows.findIndex(r => r === document.activeElement),
      next = rows[(here + step + rows.length) % rows.length];
    e.preventDefault();
    e.stopPropagation();
    next?.focus();
    next?.click();
  };
}

/** Draws the light and dark groups inside `picker` once, with only the themes in `names` when it is given, then marks the
 *  chosen theme in each and says how the pictures are drawn. The person's own colours are left out: they go on top of any
 *  theme, so every tile would look the same. */
export function paintThemePicker(picker: HTMLElement, names?: readonly string[]) {
  picker.dataset.lpCards = settings.cardStyle;
  picker.dataset.lpCorner = settings.splashCorner;
  picker.dataset.lpPanels = settings.glassPanels ? PANELS.glass : PANELS.own;
  picker.dataset.lpGrid = settings.gridShape === 'none' ? 'none' : 'dots';
  for (const mode of ['light', 'dark'] as const) {
    const group = groupOf(picker, mode);
    if (!group) continue;
    if (!group.firstElementChild) {
      group.innerHTML = THEMES.filter(t => t.mode === mode && (names?.includes(themeName(t)) ?? true))
        .map(rowOf)
        .join('');
      moveWithArrows(group);
    }
    // a name that isn't a theme shows Default as chosen, which is what the page is using
    const chosen = themeOf(mode, mode === 'dark' ? settings.darkTheme : settings.lightTheme),
      current = chosen ? themeName(chosen) : 'default';
    const rows = htmlIn(group, '.tp-row'),
      // a chosen theme with no row here leaves none checked, and the first row takes the Tab stop so the group can be reached
      stop = rows.find(row => row.dataset.v === current) ?? rows[0];
    for (const row of rows) {
      row.setAttribute('aria-checked', String(row.dataset.v === current));
      row.tabIndex = row === stop ? 0 : -1;
    }
  }
}

/** Settings' own lines under the picker: which theme Caelestia's colours go on, and whether colours of your own are set. */
export function paintThemeNote() {
  // the Follow Caelestia row says which theme its colours go on
  const mode = document.body.classList.contains('dark') ? 'dark' : 'light',
    base = themeFor(mode);
  $('caeBase').textContent = base ? `Based on ${base.name}.` : '';
  // colours of your own: not Caelestia's, which are not yours to reset
  $('themeNote').hidden = !!caelestiaFor(mode) || !Object.keys(settings.colors[mode]).length;
  $('themeReset').onclick = () => $('colReset').click();
}
