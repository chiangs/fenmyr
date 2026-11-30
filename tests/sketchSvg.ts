// The picture of drawings sent to a prototype build is drawn the way the canvas draws them: each pen's width, each ink's
// colour (a name such as butter is a colour, white shows on any paper, the pen's own ink follows the theme), the
// highlighter's see-through look, and every stroke where it sits in the box around them all. No app runs here;
// tests/drawingPicture.ts checks the picture the app makes from it.
import assert from 'node:assert';
import type { CardOf, InkPoint } from '../src/shared/model.ts';
import { penW } from '../src/shared/pen.ts';
import { sketchPictureSize, sketchSvg } from '../src/web/proto/sketchSvg.ts';
import { INKS } from '../src/web/tools/ink.ts';

const colours = { paper: 'rgb(250, 247, 242)', penInk: 'rgb(12, 34, 56)', blend: 'multiply' };
const ink = INKS.ink;
assert.ok(ink, 'the table has the dark ink');

// slow along a straight line, so a pen's ribbon is as wide as it gets for the size
const line: InkPoint[] = Array.from({ length: 60 }, (_, i) => [10 + i * 5, 30, i * 80]);
const stroke = (id: string, more: Partial<CardOf<'drawing'>> = {}): CardOf<'drawing'> => ({
  id,
  type: 'drawing',
  x: 0,
  y: 0,
  w: 320,
  h: 60,
  ow: 320,
  oh: 60,
  pts: line,
  ...more,
});
const drawn = (...strokes: CardOf<'drawing'>[]) => sketchSvg(strokes, colours).svg;
const numbers = (s: string) => [...s.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => Number(m[0]));
const ribbonHeight = (svg: string) => {
  const ys = numbers(/ d="([^"]*)"/.exec(svg)?.[1] ?? '').filter((_, i) => i % 2 === 1);
  return Math.max(...ys) - Math.min(...ys);
};
// the fill or stroke of each path, in the order drawn
const paints = (svg: string) => [...svg.matchAll(/style="(?:fill|stroke):([^";]+)/g)].map(m => m[1]);
const widths = (svg: string) => [...svg.matchAll(/stroke-width="([^"]+)"/g)].map(m => Number(m[1]));

for (const size of ['s', 'm', 'l']) {
  for (const pen of ['marker', 'hi']) {
    assert.deepStrictEqual(
      widths(drawn(stroke('a', { pen, size }))),
      [penW(pen, size)],
      `${pen} ${size} is as wide as on the canvas`,
    );
  }
  const w = penW('pen', size),
    got = ribbonHeight(drawn(stroke('a', { pen: 'pen', size })));
  assert.ok(got > w * 0.9 && got < w * 1.12 + 0.5, `a ${size} pen's ribbon is about ${w} wide, not ${got}`);
}
assert.deepStrictEqual(widths(drawn(stroke('a', { pen: 'marker', size: 7 }))), [7], 'a number is the width itself');
assert.ok(
  ribbonHeight(drawn(stroke('a', { size: 's' }))) < ribbonHeight(drawn(stroke('a', { size: 'l' }))),
  'a large pen is wider than a small one',
);

// each ink is its colour; the pen's own, or none, is the theme's
for (const name of ['butter', 'pink', 'mint', 'sky', 'coral', 'lilac']) {
  const hex = INKS[name];
  assert.ok(hex, `${name} is an ink`);
  for (const pen of ['pen', 'marker', 'hi']) {
    assert.deepStrictEqual(paints(drawn(stroke('a', { pen, ink: name }))), [hex], `${name} ${pen} is ${hex}`);
  }
}
for (const own of ['ink', undefined]) {
  for (const pen of ['pen', 'marker', 'hi']) {
    assert.deepStrictEqual(
      paints(drawn(stroke('a', { pen, ink: own }))),
      [colours.penInk],
      `${own ?? 'no ink'} ${pen} follows the theme`,
    );
  }
}

// white is circled in the dark, a little wider, and drawn first
const white = drawn(stroke('a', { pen: 'marker', size: 'm', ink: 'white' }));
assert.deepStrictEqual(paints(white), [ink, INKS.white], 'white has a dark outline beneath it');
assert.deepStrictEqual(widths(white), [penW('marker', 'm') + 3, penW('marker', 'm')], 'which is wider than it');
assert.deepStrictEqual(
  paints(drawn(stroke('a', { pen: 'pen', ink: 'white' }))),
  [ink, INKS.white],
  'and so is a white pen',
);
assert.deepStrictEqual(paints(drawn(stroke('a', { ink: 'butter' }))), [INKS.butter], 'another ink has none');

// the highlighter lets the page show through, the others don't: it is drawn at .38, and its box takes the blend the mode gave
// (the canvas puts it on the card), so the path keeps the one style attribute it has, with its colour. An SVG read as XML
// refuses a second one, and the HTML parser drops it
const styles = (svg: string) => [...svg.matchAll(/<(\w+)[^>]* style="([^"]*)"/g)].map(m => [m[1], m[2]]);
for (const blend of ['multiply', 'normal']) {
  const hi = sketchSvg([stroke('a', { pen: 'hi', ink: 'butter' })], { ...colours, blend }).svg;
  assert.match(hi, /opacity="\.38"/, `a highlighter is see-through with ${blend}`);
  assert.deepStrictEqual(
    styles(hi),
    [
      ['svg', `mix-blend-mode:${blend}`],
      ['path', `stroke:${INKS.butter}`],
    ],
    `a highlighter’s box has the ${blend} blend the mode gave and its path has one style`,
  );
}
for (const pen of ['pen', 'marker']) {
  const solid = drawn(stroke('a', { pen }));
  assert.ok(!solid.includes('opacity'), `a ${pen} is solid`);
  assert.ok(!solid.includes('mix-blend-mode'), `and a ${pen} is not blended`);
}

// the box is the strokes' union; each sits where it is in it, at its card's size, from its original size's points
const first = stroke('a', { x: -50, y: -20, w: 200, h: 100, ow: 80, oh: 40 }),
  second = stroke('b', { x: 400, y: 250, w: 100, h: 60, ow: 100, oh: 60 });
const both = sketchSvg([first, second], colours);
assert.deepStrictEqual([both.w, both.h], [550, 330], 'the box reaches from the first to the last');
assert.match(both.svg, /^<svg [^>]*width="550" height="330" viewBox="0 0 550 330">/, 'and so is the picture');
assert.ok(
  both.svg.includes(`<rect width="550" height="330" fill="${colours.paper}"/>`),
  'on paper of the board’s colour',
);
const places = [
  ...both.svg.matchAll(/<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" viewBox="([^"]+)"/g),
].map(m => m.slice(1));
assert.deepStrictEqual(
  places,
  [
    ['0', '0', '200', '100', '0 0 80 40'],
    ['450', '270', '100', '60', '0 0 100 60'],
  ],
  'each stroke is placed from the box’s corner, stretched from its first size',
);
assert.deepStrictEqual(sketchSvg([], colours), { svg: '', w: 0, h: 0 }, 'no strokes make no picture');

// a picture is read as XML, which refuses a tag with an attribute twice, so every one comes out whole
const twice = (svg: string) =>
  [...svg.matchAll(/<[^>]*>/g)].flatMap(tag => {
    const names = [...tag[0].matchAll(/\s([\w:-]+)=/g)].map(m => m[1]);
    return names.filter((n, i) => names.indexOf(n) !== i);
  });
for (const pen of ['pen', 'marker', 'hi'])
  for (const own of ['ink', 'white', 'butter'])
    assert.deepStrictEqual(twice(drawn(stroke('a', { pen, ink: own }))), [], `${own} ${pen} has no attribute twice`);

// the page's variables don't reach a picture, so none is left in it
for (const pen of ['pen', 'marker', 'hi'])
  for (const own of ['ink', 'white', 'butter', undefined])
    for (const pts of [line, [[5, 5, 0]] satisfies InkPoint[]])
      assert.ok(
        !drawn(stroke('a', { pen, ink: own, pts })).includes('var('),
        `${own ?? 'no ink'} ${pen} has no variable`,
      );

// a sketch's picture is drawn with its long edge at least 400 px, so Claude can read it, and at most 1,200
assert.deepStrictEqual(sketchPictureSize(210, 80), [400, 152], 'a small sketch is drawn bigger, its shape kept');
assert.deepStrictEqual(sketchPictureSize(80, 210), [152, 400], 'whichever way it lies');
assert.deepStrictEqual(sketchPictureSize(600, 300), [600, 300], 'one between the two is drawn as it is');
assert.deepStrictEqual(sketchPictureSize(3_000, 1_000), [1_200, 400], 'a big one is drawn smaller');
assert.deepStrictEqual(sketchPictureSize(400, 20), [400, 20], 'exactly 400 is left alone');
assert.deepStrictEqual(sketchPictureSize(1_200, 50), [1_200, 50], 'and exactly 1,200');
assert.deepStrictEqual(sketchPictureSize(300, 1), [400, 1], 'a thin line keeps a pixel of height');
assert.deepStrictEqual(sketchPictureSize(0, 0), [1, 1], 'and no box a pixel');

console.log('SKETCH SVG OK');
