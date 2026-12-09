import type { Card, CardOf } from '../../shared/model.ts';
import type { LinkPreview } from '../../shared/ops.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { save } from '../core/history.ts';
import { session, stillOn } from '../core/state.ts';
import { cardIn, changeBoard } from '../library/boardWrites.ts';
import { removeSelected } from '../myra/helpers.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { CIC, host } from './shapes.ts';
import { spotifyFill, spotifyOf } from './spotify.ts';

// ---------- links: type or paste right into the card, then it fills in the site's name and picture ----------
// what a link card draws: the box for its address until it has one, then its picture, title and description
export function linkMarkup(c: CardOf<'link'>) {
  if (!c.url) {
    const loading = c.loading ? ' loading' : '',
      draft = esc(c.draft || '');
    return `<div class="link-in${loading}">${CIC.link}<input placeholder="Add a link…" value="${draft}" spellcheck="false"></div>`;
  }
  const image = esc(c.image),
    thumb = c.image ? `background-image:url('${image}')` : '',
    domain = esc(host(c.url)),
    title = esc(c.title || c.url),
    description = esc(c.description || host(c.url));
  return `<div class="thumb" style="${thumb}"></div><div class="meta"><i class="fav" style="background-image:url('https://www.google.com/s2/favicons?sz=64&domain=${domain}')"></i><div><b>${title}</b><span>${description}</span></div></div>`;
}

export function wireLinkInput(c: CardOf<'link'>) {
  const el = cardEl(c.id),
    inp = el?.querySelector('.link-in input');
  if (!(inp instanceof HTMLInputElement) || inp.dataset.wired) return;
  inp.dataset.wired = '1';
  if (!c.loading)
    setTimeout(() => {
      // a Label added from the bar, or any field of this card, may be typed in by now, and keeps the keyboard
      if (el?.contains(document.activeElement)) return;
      inp.focus();
      inp.select();
    }, 20);
  inp.oninput = () => {
    c.draft = inp.value;
  };
  inp.onkeydown = async ev => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      inp.blur();
      if (!inp.value.trim() && !c.title) {
        session.sel = new Set([c.id]);
        removeSelected();
      }
      return;
    }
    if (ev.key !== 'Enter' || !inp.value.trim()) return;
    const u = inp.value.trim(),
      url = /^https?:/i.test(u) || /^spotify:/i.test(u) ? u : `https://${u}`;
    if (spotifyOf(url)) {
      await spotifyFill(c, url);
      selectOnly([c.id]);
      return;
    }
    c.loading = true;
    renderCard(c);
    selectOnly([c.id]);
    const boardId = session.board.id;
    let p: Partial<LinkPreview> = {};
    try {
      p = await Fenmyr.linkPreview(url);
      // ignores on purpose: a link that can't be previewed still gets its card, named by its host, and the host logs
      // the failed call
    } catch {}
    const image = p.image || '',
      found = {
        url,
        title: p.title || host(url),
        description: p.desc || host(url),
        image,
        loading: false,
        draft: '',
        h: image ? 210 : 52,
      };
    // the board can be left while this runs, so the preview goes to the card by its board and id, open or not
    let filled: Card | undefined;
    await changeBoard(boardId, b => {
      const x = cardIn(b, c.id);
      if (x?.type === 'link') filled = Object.assign(x, found);
      return !!filled;
    });
    const shown = filled;
    if (shown && stillOn(boardId)) {
      renderCard(shown);
      selectOnly([shown.id]);
      save();
    }
  };
}
