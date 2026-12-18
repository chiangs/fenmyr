// Lists and text fields in a raised look (#1041): the board list, the Unsorted items and a text field are wells with raised or
// inset pieces in them as the owner drew them, a kanban is one well with its columns flat in it, a text field has the edge that
// holds 3:1 on the panel, Polar Night's chat field has lost the tint it had, and a panel of your own colour gets an edge worked
// out for it. Clear, and Default with Glass chosen for its panels, draw every one of them as they did before, which is pinned
// here too.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES } from '../src/web/settings/themes.ts';
import { contrast, hexOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { wellLayers } from './support/patternKit.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  idea = { id: 't1', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, color: 'butter', text: 'an unsorted idea' },
  // a kanban with its three columns, which is a collection whose frame is a well in a raised look
  kanban = {
    id: 'kb',
    type: 'coll',
    x: 0,
    y: 200,
    w: 836,
    h: 300,
    r: 0,
    text: 'Backlog',
    color: 'sky',
    kanban: true,
    cols: 3,
    colNames: ['To do', 'Doing', 'Done'],
    colLimit: [0, 0, 0],
    colOf: {},
    kids: [],
  },
  board: Board = { id: 'b', name: 'B', cards: [note, kanban], links: [], tray: [idea], view: { x: 300, y: 200, z: 1 } };

// Settings is open at Myra's tab, where Her name is a text field, and the chat is open with its field
const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await installPaint(l.page);
  await l.page.click('#mPill');
  await l.page.waitForSelector('#mcForm');
  await l.page.click('#gearBtn');
  await l.page.click('#setTabs [data-tab="myra"]');
  await still(l.page);
  return l;
};

// what each piece draws, as the page computes it: a colour as the pixel it paints, a shadow as the text it is
async function drawn(page: Page) {
  return page.evaluate(() => {
    const of = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no ${selector}`);
      const s = getComputedStyle(el);
      return {
        bg: window.__paint(s.backgroundColor),
        ink: window.__paint(s.color),
        shadow: s.boxShadow,
        radius: s.borderTopLeftRadius,
        padding: s.paddingTop,
        height: Number.parseFloat(s.height),
        border: s.borderTopWidth,
      };
    };
    const body = getComputedStyle(document.body);
    return {
      kind: body.getPropertyValue('--surface-kind').trim(),
      panel: window.__paint(body.getPropertyValue('--raised-fill') || body.getPropertyValue('--surface')),
      edge: body.getPropertyValue('--field-edge').trim(),
      boards: of('#boards'),
      tray: of('#trayList'),
      item: of('.tray-item'),
      field: of('#setName'),
      popup: of('#settings .set-panel'),
      chat: of('#mcForm'),
      // her chat window is glass-ready, so its fill is painted from --vitre-fill in a layer of its own
      chatWindow: (() => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = 'var(--vitre-fill)';
        document.getElementById('mChat')?.append(probe);
        const bg = window.__paint(getComputedStyle(probe).backgroundColor);
        probe.remove();
        return { bg };
      })(),
      saved: of('#saved'),
      frame: of('.card.collection .collection-paper'),
      lane: of('.kb-lane'),
    };
  });
}
type Drawn = Awaited<ReturnType<typeof drawn>>;

const hex = ([r = 0, g = 0, b = 0]: readonly number[]) => hexOf([r, g, b]);
const insets = (shadow: string) => shadow.split('inset').length - 1;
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
    await c.check(
      `${name}: the board list is an inset well in the panel's colour, with the well radius and padding round its rows`,
      () => {
        assert.strictEqual(d.kind, 'raised');
        assert.strictEqual(insets(d.boards.shadow), WELL, 'lit and shaded from inside');
        assert.strictEqual(d.boards.radius, '28px');
        assert.strictEqual(d.boards.padding, '12px');
        assert.strictEqual(hex(d.boards.bg), tokens.panel);
      },
    );
    await c.check(`${name}: Unsorted is a well and each idea in it a raised 38 px row`, () => {
      assert.strictEqual(insets(d.tray.shadow), WELL);
      assert.strictEqual(d.tray.radius, '28px');
      assert.strictEqual(d.tray.padding, '12px');
      assert.strictEqual(insets(d.item.shadow), 1, 'the row is lit outwards, with only the faint bevel inside');
      assert.match(d.item.shadow, /2px 2px 5px/);
      assert.strictEqual(d.item.height, 38);
      assert.strictEqual(d.item.radius, '16px');
      assert.strictEqual(hex(d.item.bg), tokens.panel, "in the panel's colour");
    });
    await c.check(`${name}: a text field is a well with a 1 px edge that holds 3:1 on the panel`, () => {
      assert.strictEqual(d.edge.toLowerCase(), tokens.fieldEdge);
      assert.strictEqual(insets(d.field.shadow), WELL + 1, 'the edge and the lit and shaded sides');
      const [edge] = d.field.shadow.split(/\)\s*,/);
      assert.match(edge ?? '', /0px 0px 0px 1px inset/, 'the edge comes first, 1 px wide');
      assert.strictEqual(d.field.border, '0px', 'and is not a border');
      // Settings is a popup, which a raised look fills a step lighter than a panel, and a field in it is that colour pressed in
      assert.strictEqual(hex(d.field.bg), hex(d.popup.bg));
    });
    await c.check(`${name}: the Saved mark is a 28 px inset pill in the soft ink, which holds 3:1 on it`, () => {
      assert.strictEqual(d.saved.height, 28);
      assert.strictEqual(d.saved.radius, '999px');
      assert.strictEqual(insets(d.saved.shadow), WELL);
      assert.ok(contrast(hex(d.saved.ink), hex(d.saved.bg)) >= 3, 'the word on the pill');
    });
    await c.check(
      `${name}: a kanban is one well, and its columns lie flat in it with no fill or shade of their own`,
      () => {
        assert.strictEqual(insets(d.frame.shadow), WELL, 'the frame is pressed in');
        assert.strictEqual(hex(d.frame.bg), tokens.panel);
        assert.strictEqual(d.lane.shadow, 'none', 'no well of its own');
        assert.strictEqual(d.lane.bg[3], 0, 'no fill');
      },
    );
    await c.check(
      `${name}: the chat's field is a well with no tint of the accent and no edge, in the chat window's colour in light and the panel's in dark`,
      () => {
        // her chat window is a popup, which a raised look fills a step lighter than a panel. A light look presses its field into
        // that colour; a dark one washes a well, and presses it into the panel's colour so its inside is a panel well's
        // (tests/softChatWell.ts reads the pixels)
        assert.strictEqual(hex(d.chat.bg), id === 'default-light' ? hex(d.chatWindow.bg) : tokens.panel);
        assert.strictEqual(insets(d.chat.shadow), WELL, 'lit and shaded from inside, with no 1 px edge');
      },
    );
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
    await c.check(`${name}: the lists and fields are drawn as they were`, () => {
      assert.notStrictEqual(d.kind, 'raised');
      assert.strictEqual(d.boards.shadow, 'none', 'no well round the board list');
      assert.strictEqual(d.boards.padding, '0px');
      assert.strictEqual(d.tray.shadow, 'none', 'nor round Unsorted');
      assert.strictEqual(d.item.radius, '12px');
      assert.match(d.item.shadow, /rgba\(150, 95, 35, 0\.1\) 0px 3px 10px/, 'an idea has its own soft shadow');
      assert.strictEqual(d.saved.shadow, 'none', 'the Saved mark is plain words');
      assert.strictEqual(d.frame.shadow, 'none', 'a kanban is no well');
      assert.ok(d.lane.bg[3] > 0, 'its columns keep their tint');
      assert.strictEqual(d.field.shadow, 'none', 'a text field has no edge and no inset');
      assert.strictEqual(d.field.bg[3] < 0.2, true, 'it is a faint tint');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// a panel someone chose is the ground the edge has to hold 3:1 on, so it is worked out again for it
const own = await open({ theme: 'light', colors: { light: { panel: '#bfb8ae' } } });
try {
  await c.check('a panel of your own colour gets an edge of its own that holds 3:1 on it', async () => {
    const d = await drawn(own.page);
    assert.notStrictEqual(d.edge.toLowerCase(), THEME('default-light').fieldEdge, "not the theme's");
    assert.ok(contrast(d.edge, '#bfb8ae') >= 3, `${d.edge} holds 3:1 on the panel`);
  });
  assert.deepStrictEqual(own.errors, [], 'no page errors');
} finally {
  await own.close();
}

c.done();
