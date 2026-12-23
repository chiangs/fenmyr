// What the words of the tours, setup and /learn rest on, read from the app's own tables and markup, for tools/words-check.ts.
// Each list holds names alone, so a tool added to a group, a colour or a row's small print changes none of them. A list
// that can't be read throws and is never read as empty, since the check would then stop seeing what is added to it.
import { parseHTML } from 'linkedom';

/** What the lists are read from: the toolbar's tools, and the text of web/index.html, the kit's App.tsx and preview.ts. */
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
  if (!name) throw new Error(`${where}: a row has no name where one was looked for`);
  return name;
};
// an element's own words, without the key or the small print inside it
const ownWords = (el: Element | null) =>
  [...(el?.childNodes ?? [])].map(n => (n.nodeType === 3 ? n.textContent : '')).join('');

// a row's name is the first bold words in it, and a choice in it is a radio button
const rowName = (row: Element, where: string) => named(ownWords(row.querySelector('b')), where);

function settingsTabs({ page }: Sources) {
  const tabs = [...parseHTML(page).document.querySelectorAll('#setTabs [role="tab"]')];
  return tabs.map(t => named(ownWords(t), 'Settings tabs'));
}

function widgets({ page }: Sources) {
  const section = [...parseHTML(page).document.querySelectorAll('#settings section')].find(
    s => ownWords(s.querySelector('h3')).trim() === 'Widgets',
  );
  return [...(section?.querySelectorAll('.set-row') ?? [])].map(r => rowName(r, 'Widgets'));
}

function setup({ page }: Sources) {
  const parts = parseHTML(page).document.querySelectorAll(
    '.ob-step :is(h2, .ob-field, .set-row, .tp-grp, [role="radio"])',
  );
  return [...parts].map(el => {
    if (el.matches('.set-row, .tp-grp')) return rowName(el, 'Setup');
    return named(ownWords(el.matches('.ob-field') ? el.querySelector('span') : el), 'Setup');
  });
}

function processViews({ views }: Sources) {
  const table = views.match(/const TABS\b[^=]*= \[([\s\S]*?)\n\];/)?.[1] ?? '';
  const labels = [...table.matchAll(/label: '([^']+)'/g)].map(m => m[1] ?? '');
  if (labels.length !== [...table.matchAll(/\bid:/g)].length) throw new Error('Process views: a view has no label');
  return labels;
}

// The bar is a template: a button is written in it and named by its data-pv, or put in by a variable and named by that
function previewBar({ preview }: Sources) {
  const bar = preview.match(/<div class="pv-bar">(.*?)<\/div>/)?.[1] ?? '';
  return [...bar.matchAll(/<button([^>]*)>.*?<\/button>|\$\{(\w+)\}/g)].map(m =>
    named(m[2] ?? m[1]?.match(/data-pv="([\w-]+)"/)?.[1] ?? '', 'Preview bar'),
  );
}

export const LISTS: readonly List[] = [
  { name: 'Tool groups', read: s => s.tools.map(t => t.group), steps: ['tools'], setup: [] },
  { name: 'Settings tabs', read: settingsTabs, steps: ['settings'], setup: [2, 5] },
  { name: 'Widgets', read: widgets, steps: ['capture', 'boards', 'settings'], setup: [] },
  { name: 'Setup', read: setup, steps: ['settings'], setup: [2, 3, 4, 5] },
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

/** Each list's names by the list's own, in the app's order and each once. */
export type Names = Record<string, string[]>;

export function readLists(s: Sources): Names {
  const out: Names = {};
  for (const { name, read } of LISTS) {
    out[name] = [...new Set(read(s))];
    if (!out[name].length) throw new Error(`${name}: nothing found, so tools/wordsLists.ts must read it another way`);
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

/** The words of setup's step `n`, counted from 1: its sentences, not its rows. */
export function setupWords(page: string, n: number): string {
  const step = parseHTML(page).document.querySelector(`.ob-step[data-step="${n - 1}"]`);
  if (!step) throw new Error(`setup has no step ${n}`);
  const said = [...step.querySelectorAll('h2, p, .set-note')].map(el => named(el.textContent ?? '', `setup ${n}`));
  return said.join(' · ');
}
