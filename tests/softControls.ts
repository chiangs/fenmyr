// The switch, the slider and the segmented control in a raised theme (#1041): each sinks into the panel with the inset shadow,
// the state is the accent filling it and the handle or the chosen option stands out as a raised piece in the panel's colour.
// Clear, and Default with Glass chosen for its panels, draw the look they had before, which is pinned here too, and a custom
// accent is given a far end of its own that holds 3:1 on the panel.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES } from '../src/web/settings/themes.ts';
import { contrast, hexOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { wellLayers } from './support/patternKit.ts';
import { rect, still } from './support/settled.ts';
import { look, pixelAt } from './support/sliderProbe.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board: Board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await installPaint(l.page);
  await l.page.click('#gearBtn');
  await l.page.click('#setTabs [data-tab="appearance"]');
  await l.page.evaluate(() => document.getElementById('gridSize')?.scrollIntoView({ block: 'center' }));
  await still(l.page);
  return l;
};

// what each control draws: its own shadow and the pseudo-elements and handle that make it up, as the page computes them
async function drawn(page: Page) {
  return page.evaluate(() => {
    const css = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
    const one = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no ${selector}`);
      return el;
    };
    const scaled = (el: Element, pseudo: string) => {
      const s = css(el, pseudo),
        k = s.scale === 'none' ? 1 : Number.parseFloat(s.scale);
      return Math.round(Number.parseFloat(s.width) * k);
    };
    const on = one('#settings section[data-tab="appearance"] .tgl:checked'),
      off = one('#settings section[data-tab="appearance"] .tgl:not(:checked)'),
      wrap = one('#gridSize .slider'),
      seg = one('#setTabs'),
      chosen = one('#setTabs button[aria-selected="true"]'),
      other = one('#setTabs button[aria-selected="false"]');
    return {
      panel: window.__paint(
        css(document.body).getPropertyValue('--raised-fill') || css(document.body).getPropertyValue('--surface'),
      ),
      accentText: window.__paint(css(document.body).getPropertyValue('--accent-text')),
      surface: css(document.body).getPropertyValue('--surface').trim(),
      mark: css(document.body).getPropertyValue('--accent-mark').trim(),
      kind: css(document.body).getPropertyValue('--surface-kind').trim(),
      switchOn: {
        w: css(on).width,
        h: css(on).height,
        shadow: css(on).boxShadow,
        handle: {
          shadow: css(on, '::after').boxShadow,
          size: scaled(on, '::after'),
          fill: window.__paint(css(on, '::after').backgroundColor),
        },
        fill: {
          image: css(on, '::before').backgroundImage,
          mask: css(on, '::before').maskImage,
          opacity: css(on, '::before').opacity,
          w: css(on, '::before').width,
        },
      },
      switchOff: { fill: { opacity: css(off, '::before').opacity } },
      slider: {
        w: css(wrap).width,
        track: { w: css(wrap, '::after').width, shadow: css(wrap, '::after').boxShadow },
        fill: { image: css(wrap, '::before').backgroundImage },
      },
      seg: {
        shadow: css(seg).boxShadow,
        pill: { shadow: css(seg, '::before').boxShadow, fill: window.__paint(css(seg, '::before').backgroundColor) },
        chosen: { colour: window.__paint(css(chosen).color), weight: css(chosen).fontWeight },
        other: { weight: css(other).fontWeight },
      },
    };
  });
}
type Drawn = Awaited<ReturnType<typeof drawn>>;

// The handle is a pseudo-element of the input, which the page can't be asked about, so it is painted red where it stands, its
// shadow taken off, and read from a picture: how far across and down the red goes, and whether its corner is red.
async function handle(page: Page) {
  const style = await page.addStyleTag({
    content:
      '#gridSize .slider > input::-webkit-slider-thumb { background: #f00 !important; box-shadow: none !important; filter: none !important; }',
  });
  try {
    const box = await rect(page, '#gridSize .slider');
    const shot = await look(page, { x: box.x - 2, y: box.y - 6, width: box.width + 4, height: box.height + 12 });
    const red = (x: number, y: number) => {
      const [r, g, b] = pixelAt(shot, x, y);
      return r > 200 && g < 60 && b < 60;
    };
    const found: [number, number][] = [];
    for (let y = shot.y; y < shot.y + box.height + 12; y++)
      for (let x = shot.x; x < shot.x + shot.w; x++) if (red(x, y)) found.push([x, y]);
    const xs = found.map(([x]) => x),
      ys = found.map(([, y]) => y),
      [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { w: right - left + 1, h: bottom - top + 1, round: !red(left, top) && !red(right, bottom) };
  } finally {
    await style.evaluate(el => el.parentNode?.removeChild(el));
  }
}

const insets = (shadow: string) => shadow.split('inset').length - 1;
const hexOfPixel = ([r, g, b]: [number, number, number, number]) => hexOf([r, g, b]);
const THEME = (id: string) => {
  const t = THEMES.find(o => o.id === id);
  if (!t) throw new Error(`no theme ${id}`);
  return t.tokens;
};

const c = checks();

// Default and Polar Night, in light and in dark, which are both raised
for (const [name, settings, id] of [
  ['Default light', { theme: 'light' }, 'default-light'],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, 'polar-night-dark'],
] as const) {
  const l = await open(settings);
  try {
    const d: Drawn = await drawn(l.page);
    const tokens = THEME(id);
    const WELL = await wellLayers(l.page);
    await c.check(`${name}: the page says its surfaces are raised, with the mark the table works out`, () => {
      assert.strictEqual(d.kind, 'raised');
      assert.strictEqual(d.mark.toLowerCase(), tokens.accentMark);
      assert.ok(contrast(tokens.accentMark, tokens.panel) >= 3, 'and it holds 3:1 on the panel');
    });
    await c.check(
      `${name}: the switch is a 58 by 32 inset track with the accent for its fill and a raised 28 px disc`,
      () => {
        assert.deepStrictEqual([d.switchOn.w, d.switchOn.h], ['58px', '32px']);
        assert.strictEqual(insets(d.switchOn.shadow), WELL, 'the track takes the inset light and shade');
        assert.strictEqual(
          insets(d.switchOn.handle.shadow),
          1,
          'the disc is lit outwards, with only the faint bevel inside',
        );
        assert.match(d.switchOn.handle.shadow, /-4px -4px 4px/, 'with the small raised shadow');
        assert.match(d.switchOn.handle.shadow, /2px 2px 5px/);
        assert.strictEqual(d.switchOn.handle.size, 28);
        assert.strictEqual(hexOfPixel(d.switchOn.handle.fill), tokens.panel, "in the panel's colour");
        assert.match(d.switchOn.fill.image, /^linear-gradient\(135deg/, 'the fill is the accent fill');
        assert.strictEqual(d.switchOn.fill.mask, 'none', 'with no check mark in it');
        assert.strictEqual(d.switchOn.fill.w, '50px', 'inset 4 px from the track');
        assert.strictEqual(d.switchOn.fill.opacity, '1');
        assert.strictEqual(d.switchOff.fill.opacity, '0', 'and none when it is off');
      },
    );
    await c.check(
      `${name}: the slider is one inset track under its whole width, the accent fill, and a raised 26 px disc`,
      async () => {
        assert.strictEqual(d.slider.track.w, d.slider.w, 'the track has no gap in it');
        assert.strictEqual(insets(d.slider.track.shadow), WELL);
        assert.match(d.slider.fill.image, /^linear-gradient\(135deg/);
        assert.deepStrictEqual(
          await handle(l.page),
          { w: 26, h: 26, round: true },
          'the handle is a disc 26 px across',
        );
      },
    );
    await c.check(`${name}: the segmented control is an inset track with the chosen option raised out of it`, () => {
      assert.strictEqual(insets(d.seg.shadow), WELL);
      assert.strictEqual(insets(d.seg.pill.shadow), 1, 'the bevel');
      assert.match(d.seg.pill.shadow, /-4px -4px 4px/);
      assert.strictEqual(hexOfPixel(d.seg.pill.fill), tokens.panel, "in the panel's colour");
      assert.strictEqual(hexOfPixel(d.accentText), tokens.accentText, 'the chosen label is the accent text');
      assert.deepStrictEqual(d.seg.chosen, { colour: d.accentText, weight: '700' });
      assert.strictEqual(d.seg.other.weight, '600');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// the looks that are not raised: Clear, and a raised theme whose panels Settings has set to Glass
for (const [name, settings] of [
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Default with Glass panels', { theme: 'light', glassPanels: true }],
] as const) {
  const l = await open(settings);
  try {
    const d = await drawn(l.page);
    await c.check(`${name}: the switch, the slider and the segmented control are drawn as they were`, () => {
      assert.notStrictEqual(d.kind, 'raised');
      assert.deepStrictEqual([d.switchOn.w, d.switchOn.h], ['40px', '24px']);
      assert.match(d.switchOn.shadow, /0px 0px 0px 2px inset/, 'the switch has its ring, not the inset shadow');
      assert.notStrictEqual(d.switchOn.fill.mask, 'none', 'and the check on its handle');
      assert.strictEqual(d.switchOn.handle.size, 16);
      assert.ok(Number.parseFloat(d.slider.track.w) < Number.parseFloat(d.slider.w), 'the slider is in two halves');
      assert.strictEqual(d.slider.fill.image, 'none');
      assert.strictEqual(d.seg.pill.shadow, 'none', 'the pill is flat');
      assert.notStrictEqual(hexOfPixel(d.seg.pill.fill), hexOfPixel(d.panel), "and not the panel's colour");
      assert.strictEqual(d.seg.chosen.weight, '600');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// an accent someone chose is given its own far end, so the fill it makes holds 3:1 on the panel as the themes' own do
const own = await open({ theme: 'light', colors: { light: { accent: '#ffd400' } } });
try {
  await c.check('a custom accent gets a mark of its own that holds 3:1 on the panel', async () => {
    const d = await drawn(own.page);
    const mark = d.mark.toLowerCase();
    assert.notStrictEqual(mark, THEME('default-light').accentMark, "not the theme's");
    assert.ok(contrast(mark, THEME('default-light').panel) >= 3, `${mark} holds 3:1 on the panel`);
  });
  assert.deepStrictEqual(own.errors, [], 'no page errors');
} finally {
  await own.close();
}

c.done();
