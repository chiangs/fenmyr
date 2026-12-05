// The colours of the pictures a /vibe reads, measured on this computer: each image card's picture and each Spotify card's
// cover is drawn small on a canvas and its pixels go to paletteOf (src/shared/palette.ts), so a colour she takes from a
// picture is one that is really in it. A picture that can't be read, or whose canvas is tainted, has no palette and never
// stops a reading.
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

// What is measured of a card, as the reading is sent it: the picture of an image card, or the cover of a Spotify card, which
// is Spotify's own address or the picture itself. A cover isn't a picture of the board, so it never goes to her as one and
// only its colours do.
function srcOf(c: Card) {
  if (!isMood(c.type)) return undefined;
  if (isPictured(c.type) && c.type === 'image') return c.src ? { src: c.src, cover: false } : undefined;
  return c.type === 'spotify' && c.image ? { src: c.image, cover: true } : undefined;
}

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

/** The palette of each of these cards that is an image card with a picture or a Spotify card with a cover, at most 20 of
 *  them together, in the cards' order. A cover is named after its card, "Weird Fishes / Arpeggi cover". `nameOf` says what
 *  the reading calls a card; it is asked before anything is awaited, so the names are the board's as it was. A card whose
 *  picture can't be read, or has no colour in it, is left out. */
export async function palettesOf(cards: readonly Card[], nameOf: (id: string) => string): Promise<VibePalette[]> {
  const pictures = cards
      .flatMap(c => {
        const from = srcOf(c);
        return from ? [{ card: c.id, name: `${nameOf(c.id)}${from.cover ? ' cover' : ''}`, src: from.src }] : [];
      })
      .slice(0, PALETTE_CARDS),
    got = await Promise.all(pictures.map(p => coloursOf(p.card, p.src)));
  return pictures.flatMap(({ card, name }, i) => {
    const colours = got[i];
    return colours?.length ? [{ card, name, colours }] : [];
  });
}
