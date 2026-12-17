// The raised look's light is the board's own colour lit, not white, and its wells are deep (#1041). The light, the bevel and the
// light inside a well take the board's hue and more of its colour than the board has, so a dark look's lit edge is a warm brown or
// a navy and not a grey haze, while the lit edge stays 14 to 24 grey levels above the board. A well's shade just inside its top
// left edge is far enough below the panel, and its light at the bottom right above it, to read as deep, measured from the pixels
// the page paints; a dark look washes the whole inside a little darker, and a light one does not, since the row that is pointed
// at is filled a step below the panel and a darker inside would leave it nothing to show against. Fog and Default (light), and
// Default and Polar Night (dark) are the looks it opens; Clear keeps what it had (tests/softWells.ts).
import assert from 'node:assert';
import { hexOf, oklchOf, type Rgb } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { open } from './support/patternKit.ts';
import { rect } from './support/settled.ts';
import { look, pixelAt } from './support/sliderProbe.ts';

const LOOKS = [
  { name: 'Fog light', dark: false, settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Default light', dark: false, settings: { theme: 'light' } },
  { name: 'Default dark', dark: true, settings: { theme: 'dark' } },
  { name: 'Polar Night', dark: true, settings: { theme: 'dark', darkTheme: 'polar-night' } },
] as const;

// how far a well's shade has to reach below the panel at its edge, in grey levels, and its light above it. Before #1041's deeper
// wells they were 26 and 9 in a light look and 14 and 5 in a dark one
const SHADE = 28;
const LIGHT = 3;
// a colour with less chroma than this has no hue worth comparing
const GREY = 0.008;

const grey = (c: readonly number[]) => ((c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0)) / 3;
const turn = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);

const c = checks();

for (const l of LOOKS) {
  const run = await open(l.settings);
  const { page } = run;
  try {
    const paints = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const of = (name: string) => {
        el.style.color = `var(${name}, transparent)`;
        return window.__paint(getComputedStyle(el).color);
      };
      const out = Object.fromEntries(
        ['--board', '--lift-hi', '--lift-rim', '--sink-hi', '--sink-wash'].map(n => [n, of(n)]),
      );
      el.remove();
      return out;
    });
    const rgb = (name: string): Rgb => {
      const p = paints[name];
      assert.ok(p, name);
      return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
    };
    const board = oklchOf(hexOf(rgb('--board')));

    await c.check(
      `${l.name}: the light is the board's colour lit, not white, and stays 14 to 24 grey levels above it`,
      () => {
        const [lightness, chroma, hue] = oklchOf(hexOf(rgb('--lift-hi')));
        const lit = grey(rgb('--lift-hi')) - grey(rgb('--board'));
        assert.ok(lit >= 14 && lit <= 24, `the lit edge is ${lit.toFixed(1)} grey levels above the board`);
        assert.ok(lightness > board[0] + 0.03, 'lighter than the board');
        if (board[1] >= GREY) {
          assert.ok(
            chroma >= board[1] * 1.4,
            `chroma ${chroma.toFixed(3)} is more of the board's ${board[1].toFixed(3)}`,
          );
          // a light edge clips at white and drifts toward yellow, so only a dark look keeps the hue
          if (l.dark)
            assert.ok(turn(hue, board[2]) < 0.35, `hue ${hue.toFixed(2)} against the board's ${board[2].toFixed(2)}`);
        }
      },
    );

    await c.check(`${l.name}: the bevel and the light inside a well take the colour of the light`, () => {
      const hi = oklchOf(hexOf(rgb('--lift-hi')));
      for (const name of ['--lift-rim', '--sink-hi']) {
        const [lightness, chroma, hue] = oklchOf(hexOf(rgb(name)));
        assert.ok(lightness > board[0], `${name} is lighter than the board`);
        if (board[1] >= GREY) {
          assert.ok(chroma >= board[1], `${name} has the board's colour or more`);
          if (l.dark) assert.ok(turn(hue, hi[2]) < 0.4, `${name} is the light's hue`);
        }
      }
    });

    await c.check(
      `${l.name}: the inside of a well is ${l.dark ? 'washed a little darker' : "the panel's colour, with no wash"}`,
      () => {
        const alpha = paints['--sink-wash']?.[3] ?? 0;
        if (l.dark) assert.ok(alpha >= 0.15, `the wash is ${alpha}`);
        else assert.strictEqual(alpha, 0, 'a light look has no wash');
      },
    );

    await c.check(
      `${l.name}: a well is deep: its shade is far below the panel at the top left edge, its light above it at the bottom right`,
      async () => {
        const well = await rect(page, '#boards');
        const px = await look(page, {
          x: well.x - 8,
          y: well.y - 12,
          width: well.width + 16,
          height: well.height + 24,
        });
        // along the middle third, clear of the rows' own shade, a pixel in from the edge, and the panel five pixels out
        const across = [-20, -10, 0, 10, 20].map(d => well.x + well.width / 2 + d);
        const mean = (at: (x: number) => readonly [number, number, number]) =>
          across.map(at).reduce((s, p) => s + grey(p), 0) / across.length;
        const face = mean(x => pixelAt(px, x, well.y - 5));
        const shade = mean(x => pixelAt(px, x, well.y + 1));
        const light = mean(x => pixelAt(px, x, well.y + well.height - 2));
        assert.ok(face - shade >= SHADE, `the shade is ${(face - shade).toFixed(1)} levels below the panel`);
        assert.ok(light - face >= LIGHT, `the light is ${(light - face).toFixed(1)} levels above the panel`);
      },
    );
    assert.deepStrictEqual(run.errors, [], 'no page errors');
  } finally {
    await run.close();
  }
}

c.done();
console.log('SOFT LIGHT OK');
