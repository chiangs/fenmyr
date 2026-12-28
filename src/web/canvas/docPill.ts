import { isIgnored } from '../../shared/ignoreTag.ts';
import { type CardOf, isRecord } from '../../shared/model.ts';
import { CIC } from '../cards/shapes.ts';
import { esc } from '../ui/dom.ts';

// whether a doc, as the editor writes it, has one of these somewhere inside
const holds = (node: unknown, types: readonly string[]): boolean =>
  Array.isArray(node)
    ? node.some(n => holds(n, types))
    : isRecord(node) && (types.includes(String(node.type)) || holds(node.content, types));

const hasWords = (c: CardOf<'doc'>) => !!(c.body ?? '').trim();

// Said on a prototype's own rules or design that leaves the repo's file out. Not on one tagged #ignore: a build is not
// sent it, so its switch changes nothing.
const repoTag = (c: CardOf<'doc'>) =>
  c.role && c.ignoreRepo && !isIgnored(c) ? '<span class="guide-tag">Repo ignored</span>' : '';

// A page with lines once the doc holds something, and a blank, fainter one until then. Pointing at it says which. A doc
// can have no words and still not be empty.
function docIcon(c: CardOf<'doc'>) {
  if (hasWords(c)) return `<span class="doc-ico" data-tip="Has words">${CIC.doc}</span>`;
  if (holds(c.doc, ['image'])) return `<span class="doc-ico" data-tip="Has images">${CIC.doc}</span>`;
  if (holds(c.doc, ['table', 'horizontalRule']))
    return `<span class="doc-ico" data-tip="Has content">${CIC.doc}</span>`;
  return `<span class="doc-ico empty" data-tip="Empty">${CIC.docEmpty}</span>`;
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
