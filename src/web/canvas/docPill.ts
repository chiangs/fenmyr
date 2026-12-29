import { isIgnored } from '../../shared/ignoreTag.ts';
import { type CardOf, isRecord } from '../../shared/model.ts';
import { CIC } from '../cards/shapes.ts';
import { esc } from '../ui/dom.ts';

// whether a doc, as the editor writes it, has something with no words in it
const holds = (node: unknown): boolean =>
  Array.isArray(node) ? node.some(holds) : isRecord(node) && (WORDLESS.has(String(node.type)) || holds(node.content));
const WORDLESS = new Set(['image', 'table', 'horizontalRule']);

// Said on a prototype's own rules or design that leaves the repo's file out. Not on one tagged #ignore: a build is not
// sent it, so its switch changes nothing.
const repoTag = (c: CardOf<'doc'>) =>
  c.role && c.ignoreRepo && !isIgnored(c) ? '<span class="guide-tag">Repo ignored</span>' : '';

// A page with lines once the doc holds something, and a blank, fainter one until then. Pointing at it says which. A doc
// can have no words and still not be empty.
function docIcon(c: CardOf<'doc'>) {
  const full = !!(c.body ?? '').trim() || holds(c.doc),
    says = full ? 'Has content' : 'No content',
    icon = full ? CIC.doc : CIC.docEmpty,
    empty = full ? '' : ' empty';
  return `<span class="doc-ico${empty}" role="img" data-tip="${says}" aria-label="${says}">${icon}</span>`;
}

// A doc card is its title in a pill. A prototype's own rules or design that leaves the repo's file out says so.
export function docPill(c: CardOf<'doc'>) {
  const title = esc(c.title),
    icon = docIcon(c),
    ignored = repoTag(c);
  return `<div class="pill">${icon}<span class="text">${title}</span>${ignored}</div>`;
}

/** Puts the pill's Repo ignored mark as it should be after the doc's tags changed, without drawing the card again. */
export function syncRepoTag(c: CardOf<'doc'>, el: Element) {
  const pill = el.querySelector('.pill'),
    mark = pill?.querySelector('.guide-tag'),
    want = repoTag(c);
  if (!pill || !!mark === !!want) return;
  if (want) pill.insertAdjacentHTML('beforeend', want);
  else mark?.remove();
}
