import type { CardOf } from '../../shared/model.ts';
import { penW } from '../../shared/pen.ts';
import { INKS, inkPath } from '../tools/ink.ts';

// Drawing cards as one SVG picture, drawn the way the canvas draws each one: the same inkPath, in a box stretched from
// the card's original size to its current one. The page's CSS variables don't reach an SVG loaded as an image, so the
// two colours the canvas takes from them are given in, and none is left in the markup.
type Colours = { paper: string; penInk: string };

// A highlighter's path gets two style attributes from inkPath. The page's HTML parser keeps the first, which is the look
// the canvas has, but an SVG loaded as an image is read as XML, which refuses the whole picture over the second.
const oneStyle = (markup: string) => markup.replace(/( style="[^"]*")([^>]*) style="[^"]*"/g, '$1$2');

// Claude's docs say a picture under 200 px may be misread, and a sketched button is smaller than that, so a sketch's
// picture is drawn at least 400 px on its long edge. An SVG is vector, so drawing it bigger stays sharp. 1,200 px is the
// most, as it has always been, so a big sketch doesn't weigh down what is sent.
const SKETCH_LEAST = 400;
const SKETCH_MOST = 1_200;

/** The size of a sketch's picture, from the size of the box of strokes it shows: the long edge brought into 400 to 1,200
 *  px, the shape kept. */
export function sketchPictureSize(w: number, h: number): [number, number] {
  const long = Math.max(w, h, 1),
    scale = Math.min(SKETCH_MOST, Math.max(SKETCH_LEAST, long)) / long;
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

export function sketchSvg(strokes: readonly CardOf<'drawing'>[], colours: Colours) {
  if (!strokes.length) return { svg: '', w: 0, h: 0 };
  const left = Math.min(...strokes.map(c => c.x)),
    top = Math.min(...strokes.map(c => c.y)),
    w = Math.max(...strokes.map(c => c.x + c.w)) - left,
    h = Math.max(...strokes.map(c => c.y + c.h)) - top,
    // white ink is circled in the pen's dark so it shows on any paper
    outline = INKS.ink ?? colours.penInk;
  const inner = strokes.map(c => {
    const pen = c.pen ?? 'pen',
      halo = c.ink === 'white' ? oneStyle(inkPath(c.pts, pen, penW(pen, c.size) + 3, outline, true)) : '',
      ink = oneStyle(inkPath(c.pts, pen, c.size, c.ink, true)),
      x = c.x - left,
      y = c.y - top;
    return `<svg x="${x}" y="${y}" width="${c.w}" height="${c.h}" viewBox="0 0 ${c.ow} ${c.oh}" preserveAspectRatio="none" overflow="visible">${halo}${ink}</svg>`;
  });
  const paper = `<rect width="${w}" height="${h}" fill="${colours.paper}"/>`,
    body = inner.join('').replaceAll('var(--pen-ink)', colours.penInk),
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${paper}${body}</svg>`;
  return { svg, w, h };
}
