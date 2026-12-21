// The switch, the slider and the segmented control in a raised theme (#1041): each sinks into the panel with the inset shadow,
// the state is the accent filling it and the handle or the chosen option stands out as a raised piece in the panel's colour. A
// round handle on a track (the switch's disc, the slider's thumb) keeps the shade of a chip and none of its light, from one
// token, and the switch keeps its check on the disc. Clear, and Default with Glass chosen for its panels, draw the look they had
// before, which is pinned here too, and a custom accent is given a far end of its own that holds 3:1 on the panel.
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
    const knob = (() => {
      const probe = document.createElement('div');
      probe.style.boxShadow = 'var(--knob-shadow)';
      document.body.append(probe);
      const shadow = css(probe).boxShadow;
      probe.remove();
      return shadow;
    })();
    const on = one('#settings section[data-tab="appearance"] .tgl:checked'),
      off = one('#settings section[data-tab="appearance"] .tgl:not(:checked)'),
      wrap = one('#gridSize .slider'),
      seg = one('#setTabs'),
      chosen = one('#setTabs button[aria-selected="true"]'),
      other = one('#setTabs button[aria-selected="false"]');
    return {
      // Settings is a popup, which a raised look fills a step lighter than a panel, and what rests on it takes that fill
      popup: window.__paint(css(one('#settings .set-panel')).backgroundColor),
      panel: window.__paint(
        css(document.body).getPropertyValue('--raised-fill') || css(document.body).getPropertyValue('--surface'),
      ),
      accentText: window.__paint(css(document.body).getPropertyValue('--accent-text')),
      surface: css(document.body).getPropertyValue('--surface').trim(),
      mark: css(document.body).getPropertyValue('--accent-mark').trim(),
      kind: css(document.body).getPropertyValue('--surface-kind').trim(),
      knob,
      switchOn: {
        w: css(on).width,
        h: css(on).height,
        shadow: css(on).boxShadow,
        handle: {
          shadow: css(on, '::after').boxShadow,
          size: scaled(on, '::after'),
          fill: window.__paint(css(on, '::after').backgroundColor),
          box: [css(on, '::after').width, css(on, '::after').translate, css(on, '::after').scale],
        },
        // the track's own background: the accent's gradient in a layer that is as wide as the handle has come
        fill: { image: css(on).backgroundImage, size: css(on).backgroundSize },
        // the check, on the handle as in every look
        check: {
          mask: css(on, '::before').maskImage,
          opacity: css(on, '::before').opacity,
          colour: window.__paint(css(on, '::before').backgroundColor),
          box: [css(on, '::before').width, css(on, '::before').translate, css(on, '::before').scale],
        },
      },
      switchOff: {
        fill: { size: css(off).backgroundSize },
        check: { opacity: css(off, '::before').opacity },
      },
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

// A range input's thumb has no computed style of its own to read, so the stylesheet is read for what each rule that draws one
// sets as its shadow
async function thumbShadows(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule && r.selectorText.includes('::-webkit-slider-thumb') && r.style.boxShadow)
          found.push(r.style.boxShadow);
        if ('cssRules' in r && r.cssRules instanceof CSSRuleList) walk(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return found.filter(x => x !== 'none');
  });
}

// The two tab rows that became segmented controls in a raised look, as every other look still draws them: the picker's tabs sit
// on no track and the chosen one is on a flat pill of its own, the Pieces picker's on a track that holds a lighter pill with a
// small shadow. The control's own pill (::before) is off, so nothing slides, and a tab that is not chosen has no fill, pointed
// at or not.
async function flatTabs(page: Page) {
  await page.click('#setClose');
  await page.evaluate(() => {
    document.getElementById('stampWheel')?.classList.add('on');
    const pieces = document.getElementById('piecePick');
    if (!pieces) throw new Error('no Pieces picker');
    pieces.hidden = false;
    pieces.style.left = '500px';
    pieces.style.top = '300px';
  });
  await page.click('#wsMid', { force: true });
  await still(page);
  const read = (row: string) =>
    page.evaluate(row => {
      const css = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
      const track = document.querySelector(row),
        on = track?.querySelector('button.on'),
        off = track?.querySelector('button:not(.on)');
      if (!track || !on || !off) throw new Error(`no ${row}`);
      const filled = (el: Element) => window.__paint(css(el).backgroundColor)[3] > 0;
      return {
        pill: css(track, '::before').display,
        track: { fill: filled(track), pad: css(track).paddingTop, radius: css(track).borderTopLeftRadius },
        chosen: {
          fill: filled(on),
          shadow: css(on).boxShadow !== 'none',
          radius: css(on).borderTopLeftRadius,
          weight: css(on).fontWeight,
        },
        other: { fill: filled(off) },
      };
    }, row);
  const out = { stamps: await read('#spTabs'), pieces: await read('#piecePick .pk-tabs') };
  for (const row of ['#spTabs', '#piecePick .pk-tabs']) {
    await page.hover(`${row} button:not(.on)`);
    await still(page);
    const pointed = (await read(row)).other.fill;
    assert.strictEqual(pointed, false, `${row}: a tab that is pointed at has no fill`);
  }
  return out;
}

const insets = (shadow: string) => shadow.split('inset').length - 1;
// a computed shadow's layers: its offsets, and whether it is inset
const layersOf = (shadow: string) =>
  shadow.split(/,\s*(?![^(]*\))/).map(l => {
    const [x = 0, y = 0] = (l.replace(/\w+\([^)]*\)/g, '').match(/-?[\d.]+px/g) ?? []).map(Number.parseFloat);
    return { x, y, inset: l.includes('inset') };
  });
// the first number of a computed background-size, which is the fill's width
const widthOf = (size: string) => Number.parseFloat(size);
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
      `${name}: the switch is a 58 by 32 inset track filled by the accent, a 28 px disc with the shade only, and a check on it`,
      () => {
        assert.deepStrictEqual([d.switchOn.w, d.switchOn.h], ['58px', '32px']);
        assert.strictEqual(
          insets(d.switchOn.shadow),
          WELL + 1,
          'the track takes the inset light and shade, and its hover wash',
        );
        assert.strictEqual(d.switchOn.handle.shadow, d.knob, "the disc's shadow is --knob-shadow");
        assert.deepStrictEqual(
          layersOf(d.knob).map(l => l.inset || l.x <= 0 || l.y <= 0),
          [false],
          'one layer, below and to the right, with no light at the top left and no bevel',
        );
        assert.strictEqual(d.switchOn.handle.size, 28);
        assert.strictEqual(
          hexOfPixel(d.switchOn.handle.fill),
          hexOfPixel(d.popup),
          'in the colour of what it rests on',
        );
        assert.match(d.switchOn.fill.image, /^linear-gradient\(135deg/, 'the fill is the accent fill, in the track');
        assert.ok(
          Math.abs(widthOf(d.switchOn.fill.size) - 58) < 0.1,
          `the whole track, edge to edge, when it is on (${d.switchOn.fill.size})`,
        );
        assert.strictEqual(widthOf(d.switchOff.fill.size), 0, 'and none of it when it is off');
        assert.notStrictEqual(d.switchOn.check.mask, 'none', 'the check is drawn, as in every look');
        assert.strictEqual(d.switchOn.check.opacity, '1');
        assert.strictEqual(d.switchOff.check.opacity, '0', 'and shown only when it is on');
        assert.deepStrictEqual(
          d.switchOn.check.box,
          d.switchOn.handle.box,
          "in the disc's box, so it moves and grows with it",
        );
        const ratio = contrast(hexOfPixel(d.switchOn.check.colour), tokens.panel);
        assert.ok(ratio >= 3, `the check reads on the disc at ${ratio.toFixed(2)}:1, which needs 3:1`);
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
        assert.deepStrictEqual(
          await thumbShadows(l.page),
          ['var(--knob-shadow)'],
          "and its shadow is the disc's token",
        );
      },
    );
    await c.check(`${name}: the segmented control is an inset track with the chosen option raised out of it`, () => {
      assert.strictEqual(insets(d.seg.shadow), WELL);
      assert.strictEqual(insets(d.seg.pill.shadow), 1, 'the bevel');
      assert.match(d.seg.pill.shadow, /-2px -2px 3px/);
      assert.strictEqual(hexOfPixel(d.seg.pill.fill), hexOfPixel(d.popup), 'in the colour of what it rests on');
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
      assert.notStrictEqual(d.switchOn.check.mask, 'none', 'and the check on its handle');
      assert.strictEqual(d.switchOn.handle.size, 16);
      assert.ok(Number.parseFloat(d.slider.track.w) < Number.parseFloat(d.slider.w), 'the slider is in two halves');
      assert.strictEqual(d.slider.fill.image, 'none');
      assert.strictEqual(d.seg.pill.shadow, 'none', 'the pill is flat');
      assert.notStrictEqual(hexOfPixel(d.seg.pill.fill), hexOfPixel(d.panel), "and not the panel's colour");
      assert.strictEqual(d.seg.chosen.weight, '600');
    });
    await c.check(
      `${name}: the stamp picker's tabs and the Pieces picker's are the flat tabs they were, with no slide`,
      async () => {
        const tabs = await flatTabs(l.page);
        assert.deepStrictEqual(tabs.stamps, {
          pill: 'none',
          track: { fill: false, pad: '0px', radius: '0px' },
          chosen: { fill: true, shadow: false, radius: '12px', weight: '600' },
          other: { fill: false },
        });
        assert.deepStrictEqual(tabs.pieces, {
          pill: 'none',
          track: { fill: true, pad: '2px', radius: '12px' },
          chosen: { fill: true, shadow: true, radius: '10px', weight: '600' },
          other: { fill: false },
        });
      },
    );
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
