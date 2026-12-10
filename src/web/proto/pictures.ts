import { calledBy, isPictured } from '../../shared/cardTypes.ts';
import { MAX_PICTURES, PICTURE_TOKENS, pictureTokens } from '../../shared/contextFit.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import type { Ops } from '../../shared/ops.ts';
import { pictureCost } from '../../shared/pictureSize.ts';
import { type Box, union } from '../../shared/sketches.ts';
import { session } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';
import { idOf, type SendItem } from './sketchSend.ts';
import { sketchPictureSize, sketchSvg } from './sketchSvg.ts';

// What the builder sees of the cards, not just their words: image cards as they are, sketches drawn out, and wireframe
// screens captured as they look on the canvas, in the items' order up to the most a build takes. An item whose picture
// isn't sent is named by why, so the host can say so: its screen was out of view, the picture was too big, or the build
// had its pictures already. A picture that can't be read is left out without a word.
type Sent = Pick<Ops['protoBuild']['args'], 'pictures' | 'unseen' | 'tooBig' | 'over'>;
const MAX_BYTES = 3_000_000;

const asData = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

async function imageOf(src: string) {
  if (src.startsWith('data:image/')) return src;
  return asData(await (await fetch(src)).blob());
}

// Strokes as the canvas draws them. The board's colour is the paper because the pen's ink is chosen to read on it: light
// ink on a dark board. The highlighter's blend is the mode's, so it multiplies on a light board and doesn't on a dark one.
export async function strokesPicture(strokes: readonly CardOf<'drawing'>[]) {
  const look = getComputedStyle(document.body),
    { svg, w, h } = sketchSvg(strokes, {
      paper: look.backgroundColor,
      penInk: look.getPropertyValue('--pen-ink').trim(),
      blend: look.getPropertyValue('--m-hi-blend').trim(),
    }),
    img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = sketchPictureSize(w, h);
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

// a wireframe screen as it looks right now, or null when it isn't on screen
async function screen(c: Card) {
  const r = cardEl(c.id)?.getBoundingClientRect();
  if (!r || r.width < 4 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return null;
  return Fenmyr.captureArea({ x: r.left, y: r.top, w: r.width, h: r.height });
}

// the card table says which kinds go as pictures; an image card with no picture in it has nothing to send
export const hasPicture = (c: SendItem) =>
  c.type === 'sketch' || c.type === 'sketched' || (isPictured(c.type) && (c.type !== 'image' || !!c.src));

// the picture of these strokes is drawn at the size sketchSvg gives their joined box
function strokesTokens(strokes: readonly CardOf<'drawing'>[]) {
  const [first, ...rest] = strokes;
  if (!first) return 0;
  const box = rest.reduce<Box>(union, first);
  return pictureTokens(...sketchPictureSize(box.w, box.h));
}

// What the model is charged for an image card's picture: the data: URL goes as it is, anything else is fetched, so its size
// is the image's own, once it has loaded.
function imageTokens(src: string, id: string) {
  if (src.startsWith('data:image/')) return pictureCost(src);
  const img = cardEl(id)?.querySelector('img');
  return img?.naturalWidth && img.naturalHeight ? pictureTokens(img.naturalWidth, img.naturalHeight) : PICTURE_TOKENS;
}

// A screen is captured in device pixels at the size the host rounds its rect to. One out of view is counted too, since the
// view moves and the estimate isn't made again; one not drawn is counted at the most a picture costs.
function screenTokens(c: Card) {
  const r = cardEl(c.id)?.getBoundingClientRect();
  if (!r) return PICTURE_TOKENS;
  const pixels = (n: number) => Math.round(Math.round(n) * devicePixelRatio),
    // a card with no box (hidden in Layers) reads 0 by 0, so it is priced at the size it is drawn at when shown
    empty = !r.width || !r.height,
    { z } = session.view;
  return pictureTokens(pixels(empty ? c.w * z : r.width), pixels(empty ? c.h * z : r.height));
}

/** What the model would be charged for the picture `pictureOf` makes of an item, worked out without making it, so an
 *  estimate and the build's own fit price a picture alike. 0 for an item with no picture. */
export function pictureEstimate(c: SendItem): number {
  if (c.type === 'image') return c.src ? imageTokens(c.src, c.id) : 0;
  if (c.type === 'sketch' || (c.type === 'sketched' && c.container.type === 'section')) return strokesTokens(c.strokes);
  const on = c.type === 'sketched' ? c.container : c;
  return on.type === 'screen' ? screenTokens(on) : 0;
}

type Shot = { name: string; data: string };
const shot = (name: string, data: string | null): Shot | null => (data ? { name, data } : null);
// what calls the card, so an image card goes with its label and a screen with its name
const named = (c: Card) => calledBy(c) || c.id;

// an item's picture, 'unseen' for a screen that isn't in view, or null when there is nothing to send
async function pictureOf(c: SendItem): Promise<Shot | 'unseen' | null> {
  if (c.type === 'image') return c.src ? shot(`image ${named(c)}`, await imageOf(c.src)) : null;
  if (c.type === 'sketch') return shot(`sketch ${c.name || c.sketch.id}`, await strokesPicture(c.strokes));
  if (c.type === 'sketched' && c.container.type === 'section')
    return shot(`sketch ${named(c.container)}`, await strokesPicture(c.strokes));
  const on = c.type === 'sketched' ? c.container : c;
  if (on.type !== 'screen') return null;
  const data = await screen(on);
  return data === null ? 'unseen' : shot(`screen ${named(on)}`, data);
}

export async function picturesOf(items: readonly SendItem[]): Promise<Sent> {
  const sent: Sent = { pictures: [], unseen: [], tooBig: [], over: [] };
  for (const c of items) {
    if (!hasPicture(c)) continue;
    const id = idOf(c);
    if (sent.pictures.length >= MAX_PICTURES) {
      sent.over.push(id);
      continue;
    }
    let got = await pictureOf(c).catch(() => null);
    if (got === 'unseen') {
      sent.unseen.push(id);
      // the screen's own picture would have shown its strokes, so they go on their own
      got =
        c.type === 'sketched'
          ? await strokesPicture(c.strokes)
              .then(data => shot(`sketch on ${named(c.container)}`, data))
              .catch(() => null)
          : null;
    }
    if (!got) continue;
    if (got.data.length >= MAX_BYTES) sent.tooBig.push(id);
    else sent.pictures.push({ id, name: got.name, data: got.data });
  }
  return sent;
}
