import { srcsIn } from '../../shared/docImages.ts';
import { isIgnored } from '../../shared/ignoreTag.ts';
import type { CardOf } from '../../shared/model.ts';
import { CIC } from '../cards/shapes.ts';
import { esc } from '../ui/dom.ts';

const hasWords = (c: CardOf<'doc'>) => !!(c.body ?? '').trim();

// Said on a prototype's own rules or design that leaves the repo's file out. Not on one tagged #ignore: a build is not
// sent it, so its switch changes nothing.
const repoTag = (c: CardOf<'doc'>) =>
  c.role && c.ignoreRepo && !isIgnored(c) ? '<span class="guide-tag">Repo ignored</span>' : '';

// A page with lines once the doc holds something, and a blank, fainter one until then. Pointing at it says which. A doc of
// images alone has no words, and isn't empty.
function docIcon(c: CardOf<'doc'>) {
  if (hasWords(c)) return `<span class="doc-ico" data-tip="Has words">${CIC.doc}</span>`;
  if (srcsIn(c.doc).size) return `<span class="doc-ico" data-tip="Has images">${CIC.doc}</span>`;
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
