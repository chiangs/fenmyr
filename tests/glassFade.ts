// The surfaces that fade in and out on frosted glass (the shape picker, the stamp wheel and picker, Templates, the Pieces
// panel while a gesture moves the board, and Myra's chat) fade their glass layers and their content, never themselves: a
// surface at an opacity below 1 is a backdrop root, so its glass would show a flat tint, with the board sharp behind it, until the fade
// ended. Each is paused halfway through opening and through closing, where its own opacity is still 1, its blur layer is
// live and its layers and content are part-way; once closed it catches no click and draws nothing, and once open it is
// drawn whole, with its shadow on itself, as every glass surface has it, so its blur takes the shadow in at its edge.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { wireframeBoard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

type Seen = {
  fading: number;
  host: number;
  hostShadow: string;
  blur: string;
  before: number;
  after: number;
  layerShadow: string;
  kids: number[];
  root: string;
};

// What the surface draws, read in the page. A backdrop root is anything the blur cannot see past: a filter, a mask, a clip
// path, a backdrop filter, a blend mode, a will-change for one of them, or an opacity below 1.
function read(host: string): Seen | null {
  const el = document.querySelector(host);
  if (!(el instanceof HTMLElement)) return null;
  const style = getComputedStyle(el),
    before = getComputedStyle(el, '::before'),
    after = getComputedStyle(el, '::after');
  const isRoot = (e: Element) => {
    const s = getComputedStyle(e);
    return (
      Number(s.opacity) < 1 ||
      s.filter !== 'none' ||
      s.maskImage !== 'none' ||
      s.clipPath !== 'none' ||
      s.backdropFilter !== 'none' ||
      s.mixBlendMode !== 'normal' ||
      /filter|opacity|mask|backdrop/.test(s.willChange)
    );
  };
  let root: Element | null = el;
  while (root && !isRoot(root)) root = root.parentElement;
  return {
    fading: el
      .getAnimations({ subtree: true })
      .filter(a => a instanceof CSSTransition && a.transitionProperty === 'opacity' && a.playState === 'paused').length,
    host: Number(style.opacity),
    hostShadow: style.boxShadow,
    blur: before.backdropFilter,
    before: Number(before.opacity),
    after: Number(after.opacity),
    layerShadow: after.boxShadow,
    kids: [...el.children]
      .filter(c => getComputedStyle(c).display !== 'none')
      .map(c => Number(getComputedStyle(c).opacity)),
    root: root ? `${root.localName}${root.id ? `#${root.id}` : ''}.${[...root.classList].join('.')}` : '',
  };
}

// Arms the page to stop every opacity fade under `host` at the middle of its time, and the rest of its motion at the start,
// the moment `watch` has a class change, before a frame is drawn. Then make the change, wait for `paused`, and read.
const arm = (page: Page, host: string, watch: string) =>
  page.evaluate(
    ([host, watch]) => {
      const target = document.querySelector(watch),
        el = document.querySelector(host);
      if (!target || !el) throw new Error(`no ${host} or ${watch}`);
      const seen = new MutationObserver(() => {
        seen.disconnect();
        for (const a of el.getAnimations({ subtree: true })) {
          a.pause();
          const t = a.effect?.getTiming();
          const fade = a instanceof CSSTransition && a.transitionProperty === 'opacity';
          a.currentTime = fade ? Number(t?.delay ?? 0) + Number(t?.duration ?? 0) / 2 : 0;
        }
      });
      seen.observe(target, { attributes: true, attributeFilter: ['class'] });
    },
    [host, watch] as const,
  );
const paused = (page: Page, host: string) =>
  page.waitForFunction(
    host =>
      document
        .querySelector(host)
        ?.getAnimations({ subtree: true })
        .some(a => a.playState === 'paused'),
    host,
  );

const settleAll = async (page: Page, host: string) => {
  await page.evaluate(host => {
    for (const a of document.querySelector(host)?.getAnimations({ subtree: true }) ?? []) a.finish();
  }, host);
  await still(page);
};

const resting = (page: Page, host: string) =>
  page.evaluate(host => {
    const el = document.querySelector(host);
    if (!el) throw new Error(`no ${host}`);
    const r = el.getBoundingClientRect(),
      hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      host: Number(getComputedStyle(el).opacity),
      before: Number(getComputedStyle(el, '::before').opacity),
      after: Number(getComputedStyle(el, '::after').opacity),
      kids: [...el.children]
        .filter(c => getComputedStyle(c).display !== 'none')
        .map(c => Number(getComputedStyle(c).opacity)),
      catches: !!hit && el.contains(hit),
    };
  }, host);

type Surface = {
  name: string;
  host: string;
  // the element whose class the change is made on
  watch: string;
  // open before the test starts, and fading by a gesture rather than by opening
  startsOpen?: boolean;
  prepare?: () => Promise<void>;
  show: () => Promise<void>;
  hide: () => Promise<void>;
};

// Dragging the selected screen by its bare lower part moves the board's contents, which sets the Pieces panel aside: a press
// on the bare board would close it, and one on the screen leaves it open
const drag = async (page: Page) => {
  const at = await page.evaluate(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'signin'),
      v = window.__fenmyr.view,
      stage = document.getElementById('stage')?.getBoundingClientRect();
    if (!c || !stage) throw new Error('no screen to drag');
    return { x: stage.left + v.x + (c.x + c.w * 0.5) * v.z, y: stage.top + v.y + (c.y + c.h * 0.92) * v.z };
  });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y + 30, { steps: 6 });
};

const failed: string[] = [];
const check = (what: string, ok: boolean, detail: unknown) => {
  if (!ok) failed.push(`${what}: ${JSON.stringify(detail)}`);
};

// the raised looks draw no glass, so their layers fade with nothing to blur; Clear and Lantern, with Panels set to Glass, blur
const LOOKS = [
  { name: 'light', settings: { theme: 'light' }, blurs: false },
  { name: 'dark', settings: { theme: 'dark' }, blurs: false },
  { name: 'Clear glass', settings: { theme: 'light', lightTheme: 'clear', glassPanels: true }, blurs: true },
  { name: 'Lantern glass', settings: { theme: 'dark', darkTheme: 'lantern', glassPanels: true }, blurs: true },
];
for (const { name: look, settings, blurs } of LOOKS) {
  const l = await launch({ boards: [wireframeBoard()], open: 'wire', settings });
  const { page } = l;
  const putAway = () => page.keyboard.press('Escape');
  const tool = (kind: string) => () => page.click(`#tools [data-add="${kind}"]`);
  const surfaces: Surface[] = [
    { name: 'the shape picker', host: '#shapePick', watch: '#shapePick', show: tool('shape'), hide: putAway },
    { name: 'Templates', host: '#tplPick', watch: '#tplPick', show: tool('tpl'), hide: putAway },
    { name: 'the stamp wheel', host: '#stampWheel', watch: '#stampWheel', show: tool('stamp'), hide: putAway },
    {
      name: 'the stamp picker',
      host: '#stampPick',
      watch: '#stampPick',
      prepare: tool('stamp'),
      show: () => page.click('#wsMid'),
      hide: putAway,
    },
    {
      name: 'the Pieces panel',
      host: '#piecePick',
      watch: '#piecePick',
      startsOpen: true,
      prepare: () => page.evaluate(() => window.__fenmyr.selectOnly(['signin'])),
      show: () => page.mouse.up(),
      hide: () => drag(page),
    },
    {
      name: 'her chat',
      host: '#mChat',
      watch: '#myra',
      show: () => page.click('#mPill'),
      hide: () => page.click('#mcClose'),
    },
  ];
  try {
    await still(page);
    for (const s of surfaces) {
      const what = (step: string) => `${look}, ${s.name}, ${step}`;
      await s.prepare?.();
      await still(page);

      const fade = async (direction: 'opening' | 'closing') => {
        await arm(page, s.host, s.watch);
        await (direction === 'opening' ? s.show : s.hide)();
        await paused(page, s.host);
        const mid = await page.evaluate(read, s.host);
        assert.ok(mid, what(`${direction}: ${s.host} is not on the page`));
        check(what(`${direction}: it fades something`), mid.fading > 0, mid.fading);
        check(what(`${direction}: its own opacity stays 1, so it is no backdrop root`), mid.host === 1, mid.host);
        check(what(`${direction}: nothing above it is a backdrop root either`), mid.root === '', mid.root);
        check(
          what(`${direction}: its blur layer is ${blurs ? 'live' : 'not drawn'}`),
          mid.blur.includes('blur') === blurs,
          mid.blur,
        );
        check(what(`${direction}: its blur layer is part-way`), mid.before > 0 && mid.before < 1, mid.before);
        check(what(`${direction}: its tint layer is part-way`), mid.after > 0 && mid.after < 1, mid.after);
        check(
          what(`${direction}: its content is part-way`),
          mid.kids.length > 0 && mid.kids.every(o => o > 0 && o < 1),
          mid.kids,
        );
        await settleAll(page, s.host);
      };
      const rests = async (open: boolean) => {
        const r = await resting(page, s.host);
        const state = open ? 'open' : 'closed';
        const level = open ? 1 : 0;
        check(what(`${state}: its own opacity is 1`), r.host === 1, r.host);
        check(what(`${state}: its blur layer is ${level}`), r.before === level, r.before);
        check(what(`${state}: its tint layer is ${level}`), r.after === level, r.after);
        check(
          what(`${state}: its content is ${level}`),
          r.kids.every(o => o === level),
          r.kids,
        );
        check(
          what(`${state}: it ${open ? 'takes' : 'passes on'} a click at its middle`),
          r.catches === open,
          r.catches,
        );
        const seen = await page.evaluate(read, s.host);
        check(
          what(`${state}: ${open ? 'it draws its shadow' : 'it draws no shadow'}`),
          open ? !!seen && seen.hostShadow !== 'none' : seen?.hostShadow === 'none',
          seen?.hostShadow,
        );
        check(what(`${state}: its glass layer draws none`), seen?.layerShadow === 'none', seen?.layerShadow);
      };

      if (s.startsOpen) {
        await rests(true);
        await fade('closing');
        await rests(false);
        await fade('opening');
        await rests(true);
      } else {
        await fade('opening');
        await rests(true);
        await fade('closing');
        await rests(false);
      }
      await page.mouse.up();
      await putAway();
      await still(page);
    }
    assert.deepStrictEqual(l.errors, [], `${look}: no page errors`);
  } finally {
    await l.close();
  }
}
assert.deepStrictEqual(failed, [], `${failed.length} checks failed:\n${failed.join('\n')}`);
console.log('GLASS FADE OK');
