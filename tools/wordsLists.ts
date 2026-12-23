// What the words of the tours, setup and /learn rest on, read from the app's own tables and markup, for tools/words-check.ts.
// Each list holds names alone, so a tool added to a group, a colour or a row's small print changes none of them. A list
// that can't be read throws and is never read as empty, since the check would then stop seeing what is added to it.
import { parseHTML } from 'linkedom';
import { type TourStep, textOf } from '../src/web/app/tourPlan.ts';

/** What the lists are read from: the toolbar's tools, and the text of web/index.html, the kit's App.tsx, and
 *  the files that make the preview's bar. */
export type Sources = { tools: readonly { group: string }[]; page: string; views: string; preview: string };

type List = {
  name: string;
  read: (s: Sources) => string[];
  /** The ids of the steps of the tours and /learn that rest on it. */
  steps: readonly string[];
  /** The steps of setup that rest on it, counted from 1. */
  setup: readonly number[];
};

const named = (text: string, where: string) => {
  const name = text.replace(/\s+/g, ' ').trim();
  if (!name) throw new Error(`${where}: found no name or markup where some was looked for`);
  return name;
};
// an element's own words, without the key or the small print inside it
const ownWords = (el: Element | null) =>
  [...(el?.childNodes ?? [])].map(n => (n.nodeType === 3 ? n.textContent : '')).join('');

const rowName = (row: Element, where: string) => named(ownWords(row.querySelector('b')), where);

// what is left of `text` once every part this file knows how to read is taken out: a part it doesn't know is a part it
// would miss
function nothingLeft(text: string, where: string) {
  const left = text.trim();
  if (left) throw new Error(`${where}: can't read ${left.slice(0, 80)}, so teach tools/wordsLists.ts to`);
}

function settingsTabs({ page }: Sources) {
  const tabs = [...parseHTML(page).document.querySelectorAll('#setTabs [data-tab]')];
  return tabs.map(t => named(ownWords(t), 'Settings tabs'));
}

function layoutTab({ page }: Sources) {
  const parts = parseHTML(page).document.querySelectorAll(
    '#settings section[data-tab="layout"] :is(h3, label, .set-row)',
  );
  return [...parts].map(el => (el.matches('h3') ? named(ownWords(el), 'Layout tab') : rowName(el, 'Layout tab')));
}

// a choice is named with its row, since two rows can both have an Off
function setup({ page }: Sources) {
  const parts = parseHTML(page).document.querySelectorAll(
    '.ob-step :is(h2, .ob-field, .set-row, .tp-grp, [role="radio"])',
  );
  return [...parts].map(el => {
    if (el.matches('.set-row, .tp-grp')) return rowName(el, 'Setup');
    if (el.matches('.ob-field')) return named(ownWords(el.querySelector('span')), 'Setup');
    const row = el.closest('.set-row, .tp-grp'),
      name = named(ownWords(el), 'Setup');
    return row ? `${rowName(row, 'Setup')}: ${name}` : name;
  });
}

function processViews({ views }: Sources) {
  const table = views.match(/const TABS\b[^=]*= \[([\s\S]*?)\n\];/)?.[1] ?? '',
    view = /\{ id: '\w+', label: '([^']+)' \},?/g;
  nothingLeft(table.replace(view, ''), 'Process views');
  return [...table.matchAll(view)].map(m => m[1] ?? '');
}

// The bar is a template: its buttons, each named by its data-pv, and what variables put in it. The variables are made in
// `preview` too, some of them for a process alone, so every button in that text counts wherever it is written.
function previewBar({ preview }: Sources) {
  const where = 'Preview bar',
    bar = named(preview.match(/<div class="pv-bar">(.*?)<\/div><div class="pv-then"/)?.[1] ?? '', where),
    sizes = named(preview.match(/const DEVICES\b[^=]*= \[([^\]]*)\]/)?.[1] ?? '', where),
    button = /<button([^>]*)>.*?<\/button>/g,
    variable = /\$\{([\w.]+)\}/g,
    outside = bar.replace(button, '');
  nothingLeft(sizes.replace(/'\w+',?/g, ''), where);
  nothingLeft(outside.replace(variable, '').replace('<span class="pv-w"></span>', ''), where);
  return [
    ...new Set([
      ...[...outside.matchAll(variable)].map(m => m[1] ?? ''),
      ...[...preview.matchAll(/<button([^>]*)/g)].map(m => named(m[1]?.match(/data-pv="([\w-]+)"/)?.[1] ?? '', where)),
      ...[...sizes.matchAll(/'(\w+)'/g)].map(m => m[1] ?? ''),
    ]),
  ];
}

export const LISTS: readonly List[] = [
  { name: 'Tool groups', read: s => [...new Set(s.tools.map(t => t.group))], steps: ['tools'], setup: [] },
  { name: 'Settings tabs', read: settingsTabs, steps: ['settings'], setup: [2, 5] },
  { name: 'Layout tab', read: layoutTab, steps: ['capture', 'boards', 'settings'], setup: [] },
  { name: 'Setup', read: setup, steps: ['settings'], setup: [1, 2, 3, 4, 5] },
  {
    name: 'Process views',
    read: processViews,
    steps: ['process-preview', 'process-try', 'view-cases', 'view-walk', 'view-time', 'view-roles', 'view-spec'],
    setup: [],
  },
  {
    name: 'Preview bar',
    read: previewBar,
    steps: [
      'preview',
      'process-bar',
      'prev-size',
      'prev-point',
      'prev-camera',
      'view-spec',
      'sim-waits',
      'sim-compare',
    ],
    setup: [],
  },
];

/** Each list's names by the list's own, in the app's order. A name that comes again is numbered. */
export type Names = Record<string, string[]>;

export function readLists(s: Sources): Names {
  const out: Names = {};
  for (const { name, read } of LISTS) {
    const names = read(s);
    out[name] = names.map((n, i) => {
      const nth = names.slice(0, i).filter(x => x === n).length;
      return nth ? `${n} (${nth + 1})` : n;
    });
    if (!names.length) throw new Error(`${name}: nothing found, so tools/wordsLists.ts must read it another way`);
  }
  return out;
}

export type Change = { list: string; added: string[]; gone: string[] };

/** The lists that hold other names than `read` does. The order of names is no change: a row moved is the same row. */
export function changesSince(read: Names, now: Names): Change[] {
  return Object.keys({ ...read, ...now }).flatMap(list => {
    const was = read[list] ?? [],
      is = now[list] ?? [],
      added = is.filter(n => !was.includes(n)),
      gone = was.filter(n => !is.includes(n));
    return added.length || gone.length ? [{ list, added, gone }] : [];
  });
}

/** The words of setup's step `n`, counted from 1: its sentences and small print, not its rows' names. */
function setupWords(page: string, n: number): string {
  const step = parseHTML(page).document.querySelector(`.ob-step[data-step="${n - 1}"]`);
  if (!step) throw new Error(`setup has no step ${n}`);
  const said = [...step.querySelectorAll('h2, p, small, .set-note')].map(el =>
    named(el.textContent ?? '', `setup ${n}`),
  );
  return said.join(' · ');
}

/** The words that rest on a list, each with the step that says them. `steps` are those of the tours and /learn. */
export function wordsOn(list: Pick<List, 'steps' | 'setup'>, steps: readonly TourStep[], page: string): string[] {
  const said = list.steps.map(id => {
    const step = steps.find(s => s.id === id);
    if (!step) throw new Error(`tools/wordsLists.ts names a step "${id}" that no tour or chapter has`);
    return `${id}: ${textOf(step, { lacks: null, proto: true, controls: true })}`;
  });
  return [...said, ...list.setup.map(n => `setup ${n}: ${setupWords(page, n)}`)];
}
