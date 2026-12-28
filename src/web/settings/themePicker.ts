// The theme picker in Settings and in setup: a group of radio rows for light and one for dark, each showing the theme's
// name and a row of its colours. Settings lists every theme, setup the few that fit its step. The rows are drawn once in each place; after that only which one is selected changes.
// Choosing goes through the same data-seg handler as every other choice, so the setting is saved and the page restyled
// with no reload.
import { $ } from '../core/dom.ts';
import { htmlIn, oneIn } from '../ui/dom.ts';
import { caelestiaFor, themeFor } from './activeTheme.ts';
import { settings } from './settings.ts';
import { type Mode, THEMES, type Theme, themeName, themeOf } from './themes.ts';

// the themes setup offers: a row for every theme would not fit its step in a small window
export const SETUP_THEMES: readonly string[] = ['default', 'fog', 'midsummer', 'clear', 'polar-night', 'lantern'];

// the board (outlined, since it can be as light as the panel), the panel, the accent, then the seven card fills in order
const chipsOf = (t: Theme) => [
  t.tokens.bg,
  t.tokens.panel,
  t.tokens.accent,
  ...Object.values(t.tokens.cards).map(c => c.fill),
];

function rowOf(t: Theme) {
  const id = themeName(t),
    accessible = t.target === 'aaa',
    label = accessible ? `${t.name}, accessible` : t.name,
    sub = accessible ? '<small>Accessible</small>' : '',
    chips = chipsOf(t)
      .map(c => `<i style="background:${c}"></i>`)
      .join('');
  return `<button type="button" class="tp-row" role="radio" data-v="${id}" aria-label="${label}"><span class="tp-radio" aria-hidden="true"></span><span class="tp-name">${t.name}${sub}</span><span class="tp-chips" aria-hidden="true">${chips}</span></button>`;
}

const groupOf = (picker: HTMLElement, mode: Mode) =>
  oneIn(picker, `[data-seg="${mode === 'dark' ? 'darkTheme' : 'lightTheme'}"]`);

// the arrow keys move between the rows of a group, and a row takes the choice as it takes the focus; the arrow stops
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
 *  chosen theme in each. */
export function paintThemePicker(picker: HTMLElement, names?: readonly string[]) {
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
