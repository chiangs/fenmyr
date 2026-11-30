import { nameOf } from '../../shared/cardTypes.ts';
import { MAX_PICTURES } from '../../shared/contextFit.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import type { Ops } from '../../shared/ops.ts';
import { cardEl } from '../ui/dom.ts';
import { sketchSvg } from './sketchSvg.ts';

// What the builder sees of the cards, not just their words: image cards as they are, drawings drawn out, and wireframe
// screens captured as they look on the canvas, in the cards' order up to the most a build takes. A card whose picture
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

// A drawing as the canvas draws it. The board's colour is the paper because the pen's ink is chosen to read on it: light
// ink on a dark board.
async function drawing(c: CardOf<'drawing'>) {
  const look = getComputedStyle(document.body),
    { svg, w, h } = sketchSvg([c], { paper: look.backgroundColor, penInk: look.getPropertyValue('--pen-ink').trim() }),
    img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const scale = Math.min(1, 1200 / Math.max(w, h, 1)),
    canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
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

export const hasPicture = (c: Card) => (c.type === 'image' ? !!c.src : c.type === 'drawing' || c.type === 'screen');

const pictureOf = (c: Card) =>
  c.type === 'image' && c.src
    ? imageOf(c.src)
    : c.type === 'drawing'
      ? drawing(c)
      : c.type === 'screen'
        ? screen(c)
        : null;

export async function picturesOf(cards: readonly Card[]): Promise<Sent> {
  const sent: Sent = { pictures: [], unseen: [], tooBig: [], over: [] };
  for (const c of cards) {
    if (!hasPicture(c)) continue;
    if (sent.pictures.length >= MAX_PICTURES) {
      sent.over.push(c.id);
      continue;
    }
    const data = await Promise.resolve(pictureOf(c)).catch(() => undefined);
    if (data === null && c.type === 'screen') sent.unseen.push(c.id);
    else if (!data) continue;
    else if (data.length >= MAX_BYTES) sent.tooBig.push(c.id);
    else sent.pictures.push({ id: c.id, name: `${c.type} ${nameOf(c) || c.id}`, data });
  }
  return sent;
}
