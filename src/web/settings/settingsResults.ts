// The results of Settings' search: the list that takes the tab's place while there are words in the field, and the way
// from a result to its setting. The field keeps the focus and moves a mark through the list, as a combobox does over its
// listbox. The index is read once, as a search begins, since reading it lays out every tab.
import { $ } from '../core/dom.ts';
import { closestTo, elementById, esc, htmlIn } from '../ui/dom.ts';
import { setSeg } from '../ui/seg.ts';
import { openSettingsAt, setTab } from './colors.ts';
import { type IndexedSetting, readSettingIndex } from './settingsIndex.ts';
import { type HitGroup, matchSettings, type SettingHit } from './settingsMatch.ts';

const SHORTCUTS_AT_FIRST = 4;
const CONTROLS = 'input, select, textarea, button, a[href], [tabindex]';

type Search = {
  index: IndexedSetting[];
  /** The tab that was open when the search began, or the one clicked since. */
  tab: string;
  /** The results drawn, in the order the arrows take them. */
  shown: IndexedSetting[];
  at: number;
  allShortcuts: boolean;
};

let search: Search | null = null;

const field = () => elementById('setSearch', HTMLInputElement);
const body = () => $('settings').querySelector<HTMLElement>('.set-body');
const chosenTab = () => $('setTabs').querySelector<HTMLElement>('.on')?.dataset.tab;
const tabButtons = () => htmlIn($('setTabs'), '[data-tab]');

function lit(name: string, marks: SettingHit['marks']) {
  let out = '',
    done = 0;
  for (const [start, end] of marks) {
    const before = esc(name.slice(done, start)),
      hit = esc(name.slice(start, end));
    out += `${before}<mark>${hit}</mark>`;
    done = end;
  }
  return out + esc(name.slice(done));
}

function optionHtml(hit: SettingHit, setting: IndexedSetting, nth: number) {
  const name = lit(hit.entry.name, hit.marks),
    value = esc(setting.value),
    keys = esc(setting.keys),
    shownKeys = `<kbd class="keycap">${keys}</kbd>`,
    shownValue = value && `<span class="sr-now">${value}</span>`,
    right = hit.entry.shortcut ? shownKeys : shownValue,
    what = `<span class="sr-name">${name}</span>${right}`;
  return `<div class="sr" role="option" id="setHit${nth}" data-nth="${nth}" aria-selected="false">${what}</div>`;
}

function groupHtml(group: HitGroup, nth: number, options: string) {
  const tab = tabButtons().find(b => b.dataset.tab === group.tab),
    heading = esc(group.shortcuts ? 'Keyboard shortcuts' : tab?.textContent),
    title = `<h3 id="setHits${nth}" role="presentation">${heading}</h3>`;
  return `<div role="group" aria-labelledby="setHits${nth}">${title}${options}</div>`;
}

/** Puts the mark on one result. `scroll` keeps it in view, which the pointer, already on it, has no use for. */
function mark(nth: number, scroll: boolean) {
  if (!search) return;
  search.at = Math.max(0, Math.min(nth, search.shown.length - 1));
  let marked: HTMLElement | undefined;
  for (const option of htmlIn($('setHitList'), '.sr')) {
    const on = Number(option.dataset.nth) === search.at;
    option.setAttribute('aria-selected', String(on));
    if (on) marked = option;
  }
  if (!marked) {
    field().removeAttribute('aria-activedescendant');
    return;
  }
  field().setAttribute('aria-activedescendant', marked.id);
  if (!scroll) return;
  // the first result's heading is above it, so the top is where it is best seen
  const scroller = body();
  if (search.at === 0 && scroller) scroller.scrollTop = 0;
  else marked.scrollIntoView({ block: 'nearest' });
}

function draw() {
  if (!search) return;
  const { index, allShortcuts } = search;
  const groups = matchSettings(
    field().value,
    index.map(s => s.entry),
  );
  const byId = new Map(index.map(s => [s.entry.id, s]));
  const shown: IndexedSetting[] = [];
  let held = 0;
  const html = groups.map((group, g) => {
    const cut = group.shortcuts && !allShortcuts ? group.hits.slice(0, SHORTCUTS_AT_FIRST) : group.hits;
    held += group.hits.length - cut.length;
    const options = cut.flatMap(hit => {
      const setting = byId.get(hit.entry.id);
      return setting ? [optionHtml(hit, setting, shown.push(setting) - 1)] : [];
    });
    return groupHtml(group, g, options.join(''));
  });
  search.shown = shown;

  const found = shown.length + held;
  $('setHitList').innerHTML = html.join('');
  $('setHitList').hidden = !found;
  $('setNoHits').hidden = !!found;
  const more = $('setMoreHits');
  more.hidden = !held;
  more.textContent = `Show ${held} more`;
  field().setAttribute('aria-expanded', String(!!found));
  $('setHitCount').textContent = found === 0 ? 'No settings found' : `${found} ${found === 1 ? 'result' : 'results'}`;

  const hit = new Set(groups.flatMap(group => group.hits.map(h => h.entry.tab)));
  for (const button of tabButtons()) button.classList.toggle('no-hit', !hit.has(button.dataset.tab ?? ''));
}

function begin() {
  releaseFocus();
  const index = readSettingIndex();
  search = { index, tab: chosenTab() ?? 'general', shown: [], at: 0, allShortcuts: false };
  // a row that glowed for the last search would glow again as its tab comes back
  for (const row of htmlIn($('settings'), '.look-here')) row.classList.remove('look-here');
  setSeg($('setTabs'), null);
  body()?.classList.add('searching');
  $('setResults').hidden = false;
}

function end() {
  if (!search) return;
  const { tab } = search;
  search = null;
  const inResults = $('setResults').contains(document.activeElement);
  body()?.classList.remove('searching');
  $('setResults').hidden = true;
  $('setHitList').innerHTML = '';
  $('setHitCount').textContent = '';
  for (const button of tabButtons()) button.classList.remove('no-hit');
  field().setAttribute('aria-expanded', 'false');
  field().removeAttribute('aria-activedescendant');
  setTab(tab);
  if (inResults) field().focus();
}

function typed() {
  if (!field().value.trim()) {
    end();
    return;
  }
  if (!search) begin();
  if (!search) return;
  search.allShortcuts = false;
  draw();
  mark(0, true);
}

let holding: AbortController | null = null;
const releaseFocus = () => holding?.abort();

const firstControl = (el: HTMLElement) =>
  [el, ...htmlIn(el, CONTROLS)].find(
    c => c.matches(CONTROLS) && c.tabIndex >= 0 && !c.matches(':disabled') && c.checkVisibility(),
  );

// A row's control is in it, or, as the colour chips are, between it and the next row.
function controlOf(row: HTMLElement) {
  for (let at: Element | null = row; at; at = at.nextElementSibling) {
    if (at !== row && (!(at instanceof HTMLElement) || at.matches('.set-row, .tp-grp'))) break;
    const control = at instanceof HTMLElement ? firstControl(at) : undefined;
    if (control) return control;
  }
  return undefined;
}

// With no control to take it, a shortcut's line or a bare heading takes the focus itself, so it is read out and Tab
// goes on from there.
function focusOn(row: HTMLElement) {
  const control = controlOf(row);
  // written once, since the watcher in holdFocus would hear each write
  if (!control && !row.hasAttribute('tabindex')) row.tabIndex = -1;
  (control ?? row).focus({ preventScroll: true });
}

// Script may still be drawing what was chosen, or redrawing it: the focus, and a section's heading at the top, are kept
// through each change to the panel until the person does something.
function holdFocus(row: HTMLElement) {
  releaseFocus();
  const stop = new AbortController(),
    { signal } = stop;
  holding = stop;
  focusOn(row);
  const watcher = new MutationObserver(() => {
    const at = document.activeElement;
    // the row itself has the focus only while it has no control yet, and a redraw that takes a control away leaves none
    if (at === row || at === document.body || at === null) focusOn(row);
    if (row.localName === 'section') row.scrollIntoView({ block: 'start' });
  });
  const scroller = body();
  if (scroller) watcher.observe(scroller, { subtree: true, childList: true, attributes: true });
  signal.addEventListener('abort', () => watcher.disconnect());
  for (const type of ['pointerdown', 'keydown', 'wheel'])
    addEventListener(type, releaseFocus, { capture: true, passive: true, signal });
}

function choose(nth: number) {
  const setting = search?.shown[nth];
  if (!search || !setting) return;
  const { entry, el } = setting;
  // the list of shortcuts is drawn afresh as its tab opens, so the line is found again by its place in it
  const line = search.index.filter(s => s.entry.shortcut).indexOf(setting);
  const row = openSettingsAt(entry.tab, () => (entry.shortcut ? htmlIn($('setKeys'), '.sk-row')[line] : el));
  if (row) holdFocus(row);
}

function keys(e: KeyboardEvent) {
  if (!search || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') mark(search.at + (e.key === 'ArrowDown' ? 1 : -1), true);
  else if (e.key === 'Enter') choose(search.at);
  else return;
  e.preventDefault();
  e.stopPropagation();
}

const nthAt = (target: EventTarget | null) => closestTo(target, '.sr')?.dataset.nth;

/** Listens to the search field, and to the list it fills. */
export function initSettingsResults() {
  const input = field();
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'setHitList');
  input.setAttribute('aria-expanded', 'false');
  input.addEventListener('input', typed);
  input.addEventListener('keydown', keys);

  const list = $('setHitList');
  // the field keeps the focus
  list.onmousedown = e => e.preventDefault();
  list.onclick = e => {
    const nth = nthAt(e.target);
    if (nth !== undefined) choose(Number(nth));
  };
  list.onpointermove = e => {
    const nth = nthAt(e.target);
    if (nth !== undefined && Number(nth) !== search?.at) mark(Number(nth), false);
  };

  $('setMoreHits').onclick = () => {
    if (!search) return;
    const first = search.shown.length,
      top = body()?.scrollTop ?? 0;
    search.allShortcuts = true;
    draw();
    mark(first, false);
    const scroller = body();
    if (scroller) scroller.scrollTop = top;
    field().focus();
  };

  // a tab that is clicked, or moved to with the arrows, ends the search and stays open
  $('setTabs').addEventListener('click', e => {
    const tab = closestTo(e.target, '[data-tab]')?.dataset.tab;
    if (!tab || !search) return;
    search.tab = tab;
    field().value = '';
    typed();
  });
}
