import { isTooBig, markTooBig } from '../canvas/pictureGone.ts';
import { renderCard } from '../canvas/render.ts';
import { session } from '../core/state.ts';

const MEDIA = /^fenmyrmedia:\/\/media\/([^/?#]+)$/;

// A picture card's picture that doesn't load is asked about once each time, since a pull may have brought the note
// that says why since the last try.
async function onError(e: Event) {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const el = img.closest<HTMLElement>('.card.image'),
    src = img.getAttribute('src') ?? '',
    name = src.match(MEDIA)?.[1];
  if (!el || !name || isTooBig(src)) return;
  const why = await Fenmyr.pictureGone(decodeURIComponent(name)).catch(() => null);
  if (why?.kind !== 'tooBig') return;
  markTooBig(src);
  const card = session.board?.cards.find(c => c.id === el.dataset.id);
  if (card && el.isConnected) renderCard(card);
}

/** Listens for pictures that don't load. An image's error doesn't bubble, so it is heard on the way down. */
export function initPictureWatch() {
  document.addEventListener('error', e => void onError(e), true);
}
