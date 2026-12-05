// The colours of the pictures a /vibe reads, measured on this computer: each image card's picture is drawn small on a
// canvas and its pixels go to paletteOf (src/shared/palette.ts), so a colour she takes from a picture is one that is really
// in it. A picture that can't be read, or whose canvas is tainted, has no palette and never stops a reading.
import { isMood, isPictured } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import type { VibePalette } from '../../shared/ops.ts';
import { PALETTE_CARDS, paletteOf, type Swatch } from '../../shared/palette.ts';

// the longest side a picture is measured at: a palette doesn't need more, and it keeps a big photo quick to read
const SIDE = 64;
// how long a picture that isn't in the board is waited for, so a dead address can't hold the reading back
const WAIT = 8000;
// What was measured, by card id and the picture it was measured from, so a /vibe asked again on the same board doesn't
// decode its pictures again. A card that goes leaves its picture here until it is pushed out.
const KEEP = PALETTE_CARDS * 2;
const measured = new Map<string, { src: string; colours: Swatch[] }>();

// the picture of an image card, as the reading is sent it
const srcOf = (c: Card) => (isPictured(c.type) && isMood(c.type) && c.type === 'image' ? c.src : undefined);

// a picture as the bytes of a canvas it is drawn on; a data: URL is drawn as it is and anything else is fetched first, as
// the picture that goes to the model is
async function pixelsOf(src: string) {
  const url = src.startsWith('data:image/')
      ? src
      : URL.createObjectURL(await (await fetch(src, { signal: AbortSignal.timeout(WAIT) })).blob()),
    img = new Image();
  try {
    img.src = url;
    await img.decode();
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) throw new Error('The picture has no size');
    const scale = Math.min(1, SIDE / Math.max(w, h)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('No canvas');
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return g.getImageData(0, 0, canvas.width, canvas.height).data;
  } finally {
    if (url !== src) URL.revokeObjectURL(url);
  }
}

async function coloursOf(card: string, src: string): Promise<Swatch[] | null> {
  const have = measured.get(card);
  if (have?.src === src) return have.colours;
  try {
    const colours = paletteOf(await pixelsOf(src));
    measured.delete(card);
    for (const old of measured.keys()) {
      if (measured.size < KEEP) break;
      measured.delete(old);
    }
    measured.set(card, { src, colours });
    return colours;
  } catch {
    return null;
  }
}

/** The palette of each of these cards that is an image card with a picture, at most 20, in the cards' order. `nameOf` says
 *  what the reading calls a card; it is asked before anything is awaited, so the names are the board's as it was. A card
 *  whose picture can't be read, or has no colour in it, is left out. */
export async function palettesOf(cards: readonly Card[], nameOf: (id: string) => string): Promise<VibePalette[]> {
  const pictures = cards
      .flatMap(c => {
        const src = srcOf(c);
        return src ? [{ card: c.id, name: nameOf(c.id), src }] : [];
      })
      .slice(0, PALETTE_CARDS),
    got = await Promise.all(pictures.map(p => coloursOf(p.card, p.src)));
  return pictures.flatMap(({ card, name }, i) => {
    const colours = got[i];
    return colours?.length ? [{ card, name, colours }] : [];
  });
}
