// What Settings' search looks through, read off the panel each time it is asked for, so a row added to web/index.html is
// found with no list to keep, and a value, a theme or a section that has changed since is right.
//
// A row (.set-row, and .tp-grp for the theme pickers) with a <b> is a setting. A section with data-find is one too, for
// those whose insides script draws. data-find holds the everyday words someone might type that the name doesn't have.
import { $ } from '../core/dom.ts';
import type { SettingEntry } from './settingsMatch.ts';
import { renderShortcutList } from './shortcutList.ts';

export type IndexedSetting = {
  entry: SettingEntry;
  /** The row, or the section when the section is the setting. */
  el: HTMLElement;
  /** "On", "Off", the chosen option of a segmented choice, or ''. */
  value: string;
  /** The key's words as shown, for a shortcut or a row with a key of its own, or ''. */
  keys: string;
};

const textOf = (el: Element | null | undefined) => el?.textContent?.trim() ?? '';

// the words of a <b>, without the key shown beside them
const nameOf = (b: Element) =>
  [...b.childNodes]
    .filter(n => !(n instanceof Element && n.localName === 'kbd'))
    .map(n => n.textContent ?? '')
    .join('')
    .trim();

const aboutOf = (b: Element) => [...(b.parentElement?.querySelectorAll(':scope > small') ?? [])].map(textOf).join(' ');

function shownValue(row: Element) {
  const toggle = row.querySelector('input[type="checkbox"]');
  if (toggle instanceof HTMLInputElement) return toggle.checked ? 'On' : 'Off';
  const chosen = row.querySelector('.seg > .on');
  return chosen?.getAttribute('aria-label') ?? textOf(chosen);
}

// Read when the words are wanted: on Windows and Linux ⌘ becomes Ctrl a moment after it reaches the page
// (platform/osWords.ts), which is after the shortcuts list has just been drawn.
const setting = (entry: SettingEntry, el: HTMLElement, value: string, keyAt: Element | null): IndexedSetting => ({
  entry,
  el,
  value,
  get keys() {
    return textOf(keyAt);
  },
});

// Offered now, which being on a tab that isn't open does not change. The caller has taken tab-off away.
function offered(el: Element) {
  for (let at: Element | null = el; at && !at.matches('.set-body'); at = at.parentElement)
    if (getComputedStyle(at).display === 'none') return false;
  return true;
}

// Every tab's sections are laid out while `read` runs, and are put back before anything can be painted.
function withEveryTab<T>(body: Element, read: () => T): T {
  const closed = [...body.querySelectorAll('section.tab-off')];
  for (const section of closed) section.classList.remove('tab-off');
  try {
    return read();
  } finally {
    for (const section of closed) section.classList.add('tab-off');
  }
}

function settingsIn(section: HTMLElement): IndexedSetting[] {
  const tab = section.dataset.tab ?? '',
    heading = textOf(section.querySelector('h3'));
  const entryOf = (name: string, words: string, about: string, shortcut = false): SettingEntry => ({
    id: `${tab}/${heading}/${name}`,
    name,
    tab,
    section: heading,
    words,
    about,
    shortcut,
  });
  const found: IndexedSetting[] = [];

  if (section.dataset.find !== undefined && offered(section)) {
    const title = section.querySelector('h3, b');
    if (title) {
      const about = title.localName === 'b' ? aboutOf(title) : '';
      found.push(setting(entryOf(nameOf(title), section.dataset.find, about), section, '', null));
    }
  }
  for (const row of section.querySelectorAll<HTMLElement>('.set-row, .tp-grp')) {
    const b = row.querySelector('b');
    if (!b || !offered(row)) continue;
    const entry = entryOf(nameOf(b), row.dataset.find ?? '', aboutOf(b));
    found.push(setting(entry, row, shownValue(row), b.querySelector('kbd')));
  }
  for (const row of section.querySelectorAll<HTMLElement>('.sk-row'))
    found.push(setting(entryOf(textOf(row.firstElementChild), '', '', true), row, '', row.querySelector('kbd')));
  return found;
}

/** The settings on offer now, tab by tab as the strip has them, the keyboard shortcuts among them. */
export function readSettingIndex(): IndexedSetting[] {
  // the shortcuts are drawn when their tab first opens, which may not have happened yet
  if (!$('setKeys').firstElementChild) renderShortcutList();
  const body = $('settings').querySelector('.set-body');
  if (!body) return [];
  // by the strip's order and not the markup's, since equal matches are listed in the order they come here
  const tabs = [...$('setTabs').querySelectorAll<HTMLElement>('[data-tab]')].map(b => b.dataset.tab);
  const all = withEveryTab(body, () =>
    tabs.flatMap(tab => [...body.querySelectorAll<HTMLElement>(`section[data-tab="${tab}"]`)].flatMap(settingsIn)),
  );
  // two settings of one name in one section are told apart by their order
  const count = new Map<string, number>();
  for (const { entry } of all) {
    const nth = (count.get(entry.id) ?? 0) + 1;
    count.set(entry.id, nth);
    if (nth > 1) entry.id = `${entry.id}/${nth}`;
  }
  return all;
}
