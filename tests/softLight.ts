// The raised look's light is the board's own colour lit, not white, and its wells are deep (#1041). In a light look the light, the
// bevel and the light inside a well take the board's hue and more of its colour than the board has, and the lit edge stays 14 to 24
// grey levels above the board. A dark look turns the balance the other way, as the references for it do: its shade can only reach
// black, so the shade carries the edge and the light is a faint lift of the board in its own hue, a few grey levels above it, with
// no bevel, since a brighter or more coloured light paints a halo (an orange one round a brown board). That is read from the
// pixels the page paints round the toolbar, because a token says nothing of how the layers add up. A well's shade just inside its
// top left edge is far enough below the panel, and its light at the bottom right above it, to read as deep, measured the same
// way; a dark look washes the whole inside a little darker, and a light one does not, since the row that is pointed at is filled a
// step below the panel and a darker inside would leave it nothing to show against. Fog and Default (light), and Default and Polar
// Night (dark) are the looks it opens; Clear keeps what it had (tests/softWells.ts).
import assert from 'node:assert';
import { hexOf, oklchOf, type Rgb } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { FINISHES } from './support/finishShade.ts';
import { open } from './support/patternKit.ts';
import { rect } from './support/settled.ts';
import { look, pixelAt } from './support/sliderProbe.ts';

const LOOKS = [
  { name: 'Fog light', dark: false, settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Default light', dark: false, settings: { theme: 'light' } },
  { name: 'Default dark', dark: true, settings: { theme: 'dark' } },
  { name: 'Polar Night', dark: true, settings: { theme: 'dark', darkTheme: 'polar-night' } },
] as const;
// each look in both finishes
const RUNS = LOOKS.flatMap(l =>
  FINISHES.map(finish => ({
    name: `${l.name}, ${finish}`,
    dark: l.dark,
    settings: { ...l.settings, matte: finish === 'matte' },
  })),
);

// how far a well's shade has to reach below the panel at its edge, in grey levels, and its light above it. Before #1041's deeper
// wells they were 26 and 9 in a light look and 14 and 5 in a dark one
const SHADE = 28;
const LIGHT = 3;
// in a dark look, how far below the board the shade has to be just outside the toolbar's bottom right edge, in grey levels, and
// how far above it the board may be just outside its top left edge: the toolbar rests in the window's well and throws no light,
// which as a halo over the cards under it was too strong in a dark look
const DARK_NO_LIGHT = 1.5;
const DARK_SHADE = 15;
// a colour with less chroma than this has no hue worth comparing
const GREY = 0.008;

const grey = (c: readonly number[]) => ((c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0)) / 3;
const turn = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);

const c = checks();

for (const l of RUNS) {
  const run = await open(l.settings);
  const { page } = run;
  try {
    // What is read is the shade, a few levels deep, and the matte finish's grain moves a pixel by as much: five pixels along a well's
    // light read 2.5 to 6.8 levels, by where they fell on it. tests/matteFinish.ts has the grain
    await page.evaluate(() => document.body.style.setProperty('--grain', 'none'));
    const paints = await page.evaluate(() => {
      const el = document.createElement('div');
      // the lag run delays every change, so the probe takes none, or it would read each token before it lands
      el.style.setProperty('transition', 'none', 'important');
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
      `${l.name}: the light is the board's colour lit, not white, and ${l.dark ? 'faint' : 'strong'}`,
      () => {
        const [lightness, chroma, hue] = oklchOf(hexOf(rgb('--lift-hi')));
        const lit = grey(rgb('--lift-hi')) - grey(rgb('--board'));
        if (l.dark) assert.ok(lit >= 4 && lit <= 12, `the light is ${lit.toFixed(1)} grey levels above the board`);
        else assert.ok(lit >= 14 && lit <= 24, `the lit edge is ${lit.toFixed(1)} grey levels above the board`);
        assert.ok(lightness > board[0] + 0.03, 'lighter than the board');
        if (board[1] >= GREY) {
          // a dark light has the board's colour and a fifth more, not the several times more that paints a coloured glow
          if (l.dark)
            assert.ok(
              chroma >= board[1] && chroma <= board[1] * 1.5,
              `chroma ${chroma.toFixed(3)} against the board's ${board[1].toFixed(3)}`,
            );
          else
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

    if (l.dark)
      await c.check(
        `${l.name}: a small round button keeps a faint light along its top left edge, so it reads as centred`,
        async () => {
          const b = await rect(page, '#gearBtn');
          const px = await look(page, { x: b.x, y: b.y, width: b.width, height: b.height });
          const r = b.width / 2,
            cx = b.x + r,
            cy = b.y + r,
            k = (r - 1.5) / Math.SQRT2;
          const rim = grey(pixelAt(px, cx - k, cy - k)),
            face = grey(pixelAt(px, cx, b.y + b.height - 5));
          assert.ok(
            rim >= face + 2,
            `the top left edge (${rim.toFixed(1)}) is lighter than the face (${face.toFixed(1)})`,
          );
        },
      );

    await c.check(
      `${l.name}: the light inside a well${l.dark ? ' has' : ' and the bevel have'} the colour of the light`,
      () => {
        const hi = oklchOf(hexOf(rgb('--lift-hi')));
        for (const name of l.dark ? ['--sink-hi'] : ['--lift-rim', '--sink-hi']) {
          const [lightness, chroma, hue] = oklchOf(hexOf(rgb(name)));
          assert.ok(lightness > board[0], `${name} is lighter than the board`);
          if (board[1] >= GREY) {
            assert.ok(chroma >= board[1], `${name} has the board's colour or more`);
            if (l.dark) assert.ok(turn(hue, hi[2]) < 0.4, `${name} is the light's hue`);
          }
        }
        if (l.dark) assert.strictEqual(paints['--lift-rim']?.[3], 0, 'a dark look draws no bevel');
      },
    );

    if (l.dark)
      await c.check(`${l.name}: the shade carries the toolbar's edge, and it throws no light`, async () => {
        const tools = await rect(page, '#tools');
        const px = await look(page, {
          x: tools.x - 12,
          y: tools.y - 12,
          width: tools.width + 24,
          height: tools.height + 24,
        });
        const mid = tools.y + tools.height / 2;
        const along = [-30, -15, 0, 15, 30].map(d => mid + d);
        // pixels just outside the left edge, where a light would be, and just outside the right edge for the shade
        const mean = (xs: number[]) =>
          xs.flatMap(x => along.map(y => grey(pixelAt(px, x, y)))).reduce((a, b) => a + b, 0) /
          (xs.length * along.length);
        const ground = grey(rgb('--board'));
        const lit = mean([tools.x - 3, tools.x - 2, tools.x - 1]) - ground;
        const shade = ground - mean([tools.x + tools.width + 1, tools.x + tools.width + 2, tools.x + tools.width + 3]);
        assert.ok(lit <= DARK_NO_LIGHT, `the board is ${lit.toFixed(1)} grey levels lighter at its top left edge`);
        assert.ok(shade >= DARK_SHADE, `the shade is ${shade.toFixed(1)} levels below the board, not ${DARK_SHADE}`);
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
        const bottom = Math.round(well.y + well.height);
        const face = mean(x => pixelAt(px, x, well.y - 5));
        const shade = mean(x => pixelAt(px, x, well.y + 1));
        // The light is its brightest row at the edge, against the panel beside it. One fixed row will not do: with no graphics card,
        // as in CI, Chromium draws the light of a dark look two levels fainter, and a matte panel is a level lighter at its top
        const light = Math.max(...[1, 2, 3].map(up => mean(x => pixelAt(px, x, bottom - up))));
        const beside = grey(pixelAt(px, well.x - 5, bottom - 2));
        assert.ok(face - shade >= SHADE, `the shade is ${(face - shade).toFixed(1)} levels below the panel`);
        assert.ok(light - beside >= LIGHT, `the light is ${(light - beside).toFixed(1)} levels above the panel`);
      },
    );
    assert.deepStrictEqual(run.errors, [], 'no page errors');
  } finally {
    await run.close();
  }
}

c.done();
console.log('SOFT LIGHT OK');
