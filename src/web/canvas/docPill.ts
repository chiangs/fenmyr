import { isIgnored } from '../../shared/ignoreTag.ts';
import type { CardOf } from '../../shared/model.ts';
import { CIC } from '../cards/shapes.ts';
import { esc } from '../ui/dom.ts';

// Said on a prototype's own rules or design that leaves the repo's file out. Not on one tagged #ignore: a build is not
// sent it, so its switch changes nothing.
const repoTag = (c: CardOf<'doc'>) =>
  c.role && c.ignoreRepo && !isIgnored(c) ? '<span class="guide-tag">Repo ignored</span>' : '';

// A doc card is its title in a pill. A prototype's own rules or design that leaves the repo's file out says so.
export function docPill(c: CardOf<'doc'>) {
  const title = esc(c.title),
    ignored = repoTag(c);
  return `<div class="pill">${CIC.doc}<span class="text">${title}</span>${ignored}</div>`;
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
