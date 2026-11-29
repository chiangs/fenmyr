import { calledBy, mainWords, partText } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { esc } from '../ui/dom.ts';
import { parse } from './dialect.ts';
import {
  type Doc,
  indentLevels,
  isLinkAddress,
  type ListKind,
  MARKS_OUTERMOST_FIRST,
  type Run,
  textDoc,
  wordsOf,
} from './doc.ts';

const LIST_TAG = { bullet: 'ul', number: 'ol' } as const;

type Rows = (readonly Run[])[];
type Entry = { readonly list: ListKind; readonly start: number; readonly depth: number; readonly rows: Rows };
type Block = { readonly kind: 'text'; readonly rows: Rows } | { readonly kind: 'list'; readonly entries: Entry[] };

const wrap = (tag: string, html: string) => `<${tag}>${html}</${tag}>`;

const runHtml = (r: Run) =>
  MARKS_OUTERMOST_FIRST.reduceRight((html, m) => (r.marks & m.bit ? wrap(m.tag, html) : html), esc(r.text));

function linkHtml(href: string | undefined, html: string) {
  if (!href || !isLinkAddress(href)) return html;
  const address = esc(href);
  return `<a href="${address}">${html}</a>`;
}

// Runs side by side with the same address are one link, so its label may change style partway.
function byLink(runs: readonly Run[]) {
  const groups: { readonly href: string | undefined; readonly runs: Run[] }[] = [];
  for (const r of runs) {
    const last = groups.at(-1);
    if (last && last.href === r.href) last.runs.push(r);
    else groups.push({ href: r.href, runs: [r] });
  }
  return groups;
}

export const runsHtml = (runs: readonly Run[]) =>
  byLink(runs)
    .map(g => linkHtml(g.href, g.runs.map(runHtml).join('')))
    .join('');

// pre-wrap doesn't show a newline that ends its box, so an empty last row needs a second one.
function rowsHtml(rows: Rows) {
  const texts = rows.map(runsHtml);
  return texts.join('\n') + (texts.at(-1) === '' ? '\n' : '');
}

function blocks(doc: Doc) {
  const out: Block[] = [];
  for (const line of doc) {
    const last = out.at(-1);
    if (line.kind === 'text') {
      if (last?.kind === 'text') last.rows.push(line.runs);
      else out.push({ kind: 'text', rows: [line.runs] });
    } else if (line.kind === 'item') {
      const start = line.list === 'number' ? line.n : 0,
        entry = { list: line.list, start, depth: line.depth, rows: [line.runs] };
      if (last?.kind === 'list') last.entries.push(entry);
      else out.push({ kind: 'list', entries: [entry] });
    } else if (last?.kind === 'list') last.entries.at(-1)?.rows.push(line.runs);
  }
  return out;
}

function openTag(e: Entry, attrs: string) {
  if (e.list === 'bullet') return `<ul${attrs}>`;
  if (e.start === 1) return `<ol${attrs}>`;
  const start = e.start;
  return `<ol start="${start}"${attrs}>`;
}

function listHtml(entries: readonly Entry[], rowsOf = rowsHtml, attrs = '') {
  const open: ListKind[] = [];
  let html = '';
  const closeTo = (depth: number) => {
    while (open.length > depth) {
      const tag = LIST_TAG[open.pop() ?? 'bullet'];
      html += `</li></${tag}>`;
    }
  };
  for (const e of entries) {
    closeTo(e.depth);
    if (open.length === e.depth && open[e.depth - 1] !== e.list) closeTo(e.depth - 1);
    if (open.length === e.depth) html += '</li>';
    else {
      html += openTag(e, attrs);
      open.push(e.list);
    }
    const rows = rowsOf(e.rows);
    html += `<li>${rows}`;
  }
  closeTo(0);
  return html;
}

export const render = (doc: Doc) =>
  blocks(doc)
    .map(b => (b.kind === 'text' ? rowsHtml(b.rows) : listHtml(b.entries)))
    .join('');

// While a note is typed in, every line outside a list is a block of its own: the shape Chromium's list commands keep
// intact. A newline beside a list would join two lines when an item leaves it.
const editRowsHtml = (rows: Rows) => {
  const html = rowsHtml(rows);
  return html === '\n' ? '<br>' : html;
};
const rowDivs = (rows: Rows) =>
  rows
    .map(r => {
      const row = runsHtml(r) || '<br>';
      return `<div>${row}</div>`;
    })
    .join('');
const editBlockHtml = (b: Block) => (b.kind === 'list' ? listHtml(b.entries, editRowsHtml) : rowDivs(b.rows));

type Note = { readonly body?: string; readonly rich?: boolean };

export const renderForEditing = (doc: Doc) => blocks(doc).map(editBlockHtml).join('');

// Other apps ignore newlines in HTML and space lists out, so the copy for them breaks an item's rows with <br> and keeps
// its lists as tight as a note draws them.
const TIGHT = ' style="margin:0"';
const clipRowsHtml = (rows: Rows) => rows.map(runsHtml).join('<br>') || '<br>';
const clipBlockHtml = (b: Block) => (b.kind === 'list' ? listHtml(b.entries, clipRowsHtml, TIGHT) : rowDivs(b.rows));
export const clipboardHtmlOf = (note: Note) =>
  blocks(note.rich ? parse(note.body ?? '') : textDoc(note.body ?? ''))
    .map(clipBlockHtml)
    .join('');

// Docs' editor holds a list item as a paragraph with any list under it after that paragraph, and a row break as <br>.
// A Doc already spaces its paragraphs, so a blank line goes, as it does when a plain note drops in.
const docsRowsHtml = (rows: Rows) => wrap('p', rows.map(runsHtml).join('<br>'));
const paragraphs = (rows: Rows) =>
  rows
    .filter(r => wordsOf(r).trim())
    .map(r => wrap('p', runsHtml(r)))
    .join('');
const docsBlockHtml = (b: Block) => (b.kind === 'list' ? listHtml(b.entries, docsRowsHtml) : paragraphs(b.rows));
export const docsHtmlOf = (body: string) => blocks(parse(body)).map(docsBlockHtml).join('');

// pre-wrap hides a plain note's last newline, so the editor leaves it out too.
export const editHtmlOf = (note: Note) =>
  renderForEditing(note.rich ? parse(note.body ?? '') : textDoc((note.body ?? '').replace(/\n$/, '')));

const HTML_BY_TEXT_MAX = 2000;
const htmlByText = new Map<string, string>();

export function htmlOf(note: Note) {
  if (!note.rich) return esc(note.body);
  const body = note.body ?? '';
  let html = htmlByText.get(body);
  if (html === undefined) {
    html = render(parse(body));
    if (htmlByText.size >= HTML_BY_TEXT_MAX) htmlByText.delete(htmlByText.keys().next().value ?? '');
    htmlByText.set(body, html);
  }
  return html;
}

const bare = (s: string) =>
  s
    .trim()
    .replace(/^(https?:\/\/|mailto:)/i, '')
    .replace(/\/$/, '')
    .toLowerCase();

const plainWords = (runs: readonly Run[]) =>
  byLink(runs)
    .map(({ href, runs }) => {
      const label = wordsOf(runs);
      return !href || bare(label) === bare(href) ? label : `${label} (${href})`;
    })
    .join('');

export function plainOf(note: Note) {
  const body = note.body ?? '';
  if (!note.rich) return body;
  const doc = parse(body),
    indents = indentLevels(doc);
  return doc
    .map((line, i) => {
      const marker = line.kind !== 'item' ? '' : line.list === 'number' ? `${line.n}. ` : '• ';
      return '  '.repeat(indents[i] ?? 0) + marker + plainWords(line.runs);
    })
    .join('\n');
}

// what a card says as plain words: a note's with its formatting read out, else the words its type keeps
export const plainWordsOf = (c: Card) => (c.type === 'note' ? plainOf(c) : (mainWords(c) ?? ''));

/** What a card is called, as a person reads it: a note's body is its words with the formatting read out. */
export const calledAs = (c: Card) =>
  calledBy(c, (card, key) => (card.type === 'note' && key === 'body' ? plainOf(card).trim() : partText(card, key)));
