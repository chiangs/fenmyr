// A window nobody is looking at draws nothing, wherever it was left. Each scene is a place a person leaves Fenmyr
// sitting: it is opened, the away signal comes on, the decorative motion rests, and then the window is counted for two
// seconds. A scene that fails is named with what is still going: the animation and what it runs on, the rAF call site,
// the timer's source line, an SVG animation that is not paused, or compositor frames that nothing above explains. A new
// feature that animates, loops or polls while the window is away fails here, on the surface it was added to.
//
// Left out on purpose, because each means something and ends by itself: Myra working (her glow, the chat's dots and
// bar), a recording, a running timer and a build. The prototype preview is left out because it runs the person's own code.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { allCardTypes } from '../src/shared/cardTypes.ts';
import { REST_WHILE_AWAY } from '../src/web/ui/awayRests.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import * as counts from './support/idleCounts.ts';
import { type Board, launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { between, mark, startTrace, type TraceEvent } from './support/trace.ts';

const WINDOW_MS = 2000;
// a shorter window, for Settings' seven tabs, each looked at with the window away the whole while, and for the scenes
// that have little on them
const VIEW_MS = 1000;

const stamp = (way: string, i: number) => ({
  id: `mv-${way}`,
  type: 'stamp',
  x: i * 90,
  y: 1100,
  w: 70,
  h: 70,
  r: 0,
  color: 'white',
  src: 'stamps/myra-love.png',
  mv: way,
});
const WAYS = ['wiggle', 'hop', 'shake', 'float', 'pulse', 'squish', 'spin'];
const card = (id: string, type: string, x: number, y: number, more: Record<string, unknown>) => ({
  id,
  type,
  x,
  y,
  w: 220,
  h: 140,
  r: 0,
  color: 'white',
  ...more,
});
// Every kind of card, each way a stamp moves, and the birthday note, whose Myra spins on a card that stays on the board
const everyCard: Board = {
  ...everyOfflineCard(),
  id: 'every',
  cards: [
    ...everyOfflineCard().cards,
    ...WAYS.map(stamp),
    card('birthday', 'note', 1700, 400, {
      w: 260,
      h: 190,
      color: 'butter',
      myra: true,
      myraImg: 'stamps/myra-party.png',
      myraMv: 'spin',
      name: 'Happy birthday',
      text: 'Many happy returns',
    }),
    card('video', 'video', 1700, 700, { w: 360, h: 246, title: 'A video', notIncluded: true }),
    card('unknown', 'unknown', 2100, 700, { original: {} }),
    card('spotify', 'spotify', 2100, 400, {
      w: 300,
      h: 152,
      title: 'A track',
      url: 'https://open.spotify.com/track/abcdefghij12',
      kind: 'track',
      sid: 'abcdefghij12',
    }),
  ],
  view: { x: 60, y: 140, z: 0.5 },
};
// the boards that hold nothing that moves, so what a scene shows on one is its own
const plain = (id: string, cards: Board['cards'], more: Partial<Board> = {}): Board => ({
  id,
  name: id,
  cards,
  links: [],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
  ...more,
});
const notes = ['n1', 'n2', 'n3'].map((id, i) => card(id, 'note', 400 + i * 260, 200, { color: 'butter', text: id }));
const BOARDS = [
  everyCard,
  plain('empty', []),
  plain('select', notes),
  plain('chat', notes.slice(0, 1), {
    chat: [
      { who: 'me', text: 'What should I do next?', t: 1 },
      { who: 'myra', text: 'Start with the note on the left.', t: 2 },
    ],
  }),
  plain('doc', [
    card('d1', 'doc', 600, 300, {
      w: 240,
      h: 52,
      text: 'A doc',
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Doc body' }] }] },
    }),
  ]),
];

type Scene = {
  name: string;
  // opens it, as a person does
  open: (page: Page) => Promise<void>;
  // a selector that matches while it is open, so a scene that did not open fails and does not pass for resting
  shows: string;
  close?: (page: Page) => Promise<void>;
  // what else is looked at while the window stays away, one window each, as a tab of Settings is
  views?: [name: string, show: (page: Page) => Promise<void>][];
  ms?: number;
  // goes away by a quiet spell as long as this, and then does this
  away?: [quiet: number, then: (page: Page) => Promise<void>];
};

// a click that the page sees but not as input, which would end the away signal
const press = (selector: string) => (page: Page) =>
  page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.click(), selector);
const board = (id: string) => async (page: Page) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
};
const over = (open: (page: Page) => Promise<unknown>) => async (page: Page) => {
  await board('empty')(page);
  await open(page);
};
const TABS = ['general', 'appearance', 'layout', 'board', 'myra', 'connections', 'about'];

// The tour and setup come last: leaving either has Myra say something, which hides again a few seconds later.
const SCENES: Scene[] = [
  { name: 'a board of every card', open: board('every'), shows: '#cards .card.stamp' },
  {
    name: 'a selection and its bar',
    open: async page => {
      await board('select')(page);
      await page.evaluate(() => window.__fenmyr.selectOnly(['n1', 'n2']));
      await page.waitForFunction(() => document.getElementById('rh')?.classList.contains('on'));
    },
    shows: '#selbar',
    close: page => page.evaluate(() => window.__fenmyr.selectOnly([])),
  },
  {
    name: "Myra's chat with a conversation",
    open: async page => {
      await board('chat')(page);
      await press('#mPill')(page);
      await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    },
    shows: '#mcList .mc-msg',
    close: press('#mcClose'),
  },
  {
    name: 'Settings',
    open: over(press('#gearBtn')),
    shows: '#settings.on',
    close: press('#setClose'),
    views: TABS.map(tab => [tab, press(`#setTabs [data-tab="${tab}"]`)]),
    ms: VIEW_MS,
  },
  {
    name: 'Home',
    open: over(page => page.evaluate(() => window.__fenmyr.openHome())),
    shows: '#home',
    close: press('#homeClose'),
  },
  {
    name: 'a doc',
    open: async page => {
      await board('doc')(page);
      await page.locator('#cards .card.doc').first().dblclick();
      await page.waitForSelector('.dv-prose');
    },
    shows: '#docview',
    close: press('#dvClose'),
  },
  {
    name: 'an empty board, Myra dozing',
    open: board('empty'),
    shows: '#stage',
    ms: VIEW_MS,
    away: [
      16 * 60_000,
      async page => {
        assert.strictEqual(
          await page.evaluate(() => window.__fenmyr.dozeCheck() && window.__fenmyr.currentPose()),
          'sleepy',
        );
      },
    ],
  },
  {
    name: 'the tour',
    open: over(page => page.evaluate(() => window.__fenmyr.startTour())),
    shows: '#coach.on',
    close: press('#coachSkip'),
    ms: VIEW_MS,
  },
  {
    name: 'setup',
    open: over(page => page.evaluate(() => window.__fenmyr.openSetup())),
    shows: '#onboard.on',
    close: press('#obSkip'),
    ms: VIEW_MS,
  },
];

const l = await launch({
  boards: BOARDS,
  open: 'every',
  settings: { motion: true, tilt: true, chatKeep: 'board' },
  flags: ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'],
  prepare: async context => {
    await counts.install(context);
    await context.addInitScript(() => {
      // a mouse that hovers, as a desktop has, so the cursor's name tag is drawn and wobbles; the launch's flag for it
      // (MOUSE) leaves the page too busy for the test helpers to call it still
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => matchMedia(query.includes('hover: hover') ? 'all' : query);
      // With every transition started late (tools/run-tests.ts --lag), the name tag's SVG animation, which changes the
      // path's d on every frame, starts a transition on every frame, and the page is never still. The tag has no
      // transition of its own.
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.mcur .tagbg path { transition: none !important; }';
        document.head.append(style);
      });
    });
  },
});
const { page, app } = l;
await page.mouse.move(700, 450);
const cdp = await app.context().newCDPSession(page);

// What the page did in a window that drew frames, for the failure to name when nothing else does: the work that
// produces a frame, and the events that came to it.
const WORK = ['Animation', 'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'UpdateLayoutTree', 'Layout', 'Paint'];
function workIn(events: TraceEvent[]) {
  const work = events.filter(e => WORK.includes(e.name));
  const kinds = [...new Set(work.map(e => (e.detail ? `${e.name} ${e.detail}` : e.name)))].sort();
  return kinds.map(
    kind => `${work.filter(e => (e.detail ? `${e.name} ${e.detail}` : e.name) === kind).length} ${kind}`,
  );
}

// Counts a window of `ms`, whatever is in it: the rAF and timer calls, what is still moving at its end, and the frames
// the compositor drew.
async function measure(ms: number) {
  const trace = await startTrace(cdp);
  await counts.open(page);
  await mark(page, 'window-start');
  // sleeps on purpose: the window is the measurement
  await page.waitForTimeout(ms);
  await mark(page, 'window-end');
  const seen = await counts.close(page);
  const events = between(await trace.stop(), 'window-start', 'window-end');
  const frames = events.filter(e => e.name === 'DrawFrame').length;
  return { seen, frames, work: workIn(events) };
}

// Every way a window that is away still draws: a line that names it, by what it is (so the same drain in two windows is
// one key, whatever its count).
function stillGoing({ seen, frames, work }: Awaited<ReturnType<typeof measure>>, ms: number): Map<string, string> {
  const asked = Math.ceil(ms / 1000) + 1;
  const found = new Map<string, string>();
  for (const [stack, n] of Object.entries(seen.raf)) {
    const at = counts.sourceOf(stack);
    found.set(`rAF at ${at}`, `${n} rAF callbacks, asked for at ${at}`);
  }
  for (const [stack, n] of Object.entries(seen.timers)) {
    const at = counts.sourceOf(stack);
    if (n > asked) found.set(`timer at ${at}`, `a timer fired ${n} times in ${ms / 1000} s, set at ${at}`);
  }
  for (const a of seen.animations) found.set(`animation ${a}`, `${a}, which never ends`);
  for (const s of seen.svg) found.set(`SVG in ${s}`, `an SVG animation in ${s} that is not paused`);
  if (frames)
    found.set('frames', `the compositor drew ${frames} frames, after ${work.join(', ') || 'no work on the page'}`);
  return found;
}

// A window that finds something is taken again at once, and only what is still going in both is a drain: the tail of what
// the scene before did, or of what opened this one, ends by itself, and a loop, a timer or an animation does not.
async function lookAt(ms: number): Promise<string[]> {
  const first = stillGoing(await measure(ms), ms);
  if (!first.size) return [];
  const second = stillGoing(await measure(ms), ms);
  return [...second].filter(([key]) => first.has(key)).map(([, line]) => line);
}

const problems: string[] = [];
try {
  // the board holds every kind of card, so a new kind fails here until it is put on it
  const kinds: string[] = await page.evaluate(() => window.__fenmyr.board.cards.map(c => c.type));
  assert.deepStrictEqual(
    allCardTypes().filter(type => !kinds.includes(type)),
    [],
    'the board of every card lacks a kind of card',
  );

  // the count works: a window in use asks for frames, draws them, runs timers and has things that move
  // (a slow start can leave the window away already, so it is woken first)
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
  await page.waitForFunction(() => !document.body.classList.contains('away'), null, { polling: 50 });
  const ticker = await page.evaluate(() => window.setInterval(() => {}, 100));
  const used = await measure(1000);
  await page.evaluate(id => clearInterval(id), ticker);
  assert.ok(Object.keys(used.seen.raf).length > 0, 'a window in use asks for frames');
  assert.ok(
    Object.values(used.seen.timers).some(n => n >= 5),
    'and runs a timer every 100 ms',
  );
  assert.ok(used.seen.animations.length > 0, 'and has something moving');
  assert.ok(used.frames > 0, `and the trace sees it drawn (${used.frames} DrawFrame; ${used.work.join(', ')})`);
  assert.ok(used.seen.svg.length > 0, "and the cursor's name tag wobbles");

  // The update check starts four seconds after the page does, and the bar and the Settings row it fills draw once, when
  // it is answered; it stores when it was last answered. The first scene waits for that.
  await page
    .waitForFunction(() => localStorage.getItem('fenmyr:updChecked') !== null, null, { timeout: 10000 })
    .catch(() => undefined);
  await still(page);

  for (const scene of SCENES) {
    await scene.open(page);
    await still(page);
    assert.ok(await page.locator(scene.shows).first().isVisible(), `${scene.name} did not open`);
    // What rests while away (the table in src/web/ui/awayRests.ts) plays out the cycle it is in first, and the pill's wobble
    // takes eight seconds, so each is put near the end of its cycle: how it rests is tests/away.ts's, and this is about
    // what is left after. A field in focus is let go, as a window that is blurred lets go of its caret, which blinks and
    // draws.
    await page.evaluate(
      table => {
        for (const a of document.getAnimations()) {
          const rests =
            a instanceof CSSAnimation &&
            table.some(r => (r.kind === 'prefix' ? a.animationName.startsWith(r.name) : a.animationName === r.name));
          if (rests && a.effect) {
            const { delay, duration } = a.effect.getComputedTiming();
            a.currentTime = Number(delay) + 0.97 * Number(duration);
          }
        }
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      },
      REST_WHILE_AWAY.map(({ name, kind }) => ({ name, kind })),
    );
    const [quiet, then] = scene.away ?? [10 * 60_000, async () => undefined];
    await page.evaluate(ms => {
      window.__fenmyr.bdActive(ms);
      window.__fenmyr.awayCheck();
    }, quiet);
    await then(page);
    await page.waitForFunction(() => document.body.classList.contains('away'), null, { polling: 50, timeout: 15000 });

    for (const [i, [view, show]] of (scene.views ?? [['', async () => undefined] as const]).entries()) {
      await show(page);
      // what the window's coming on, or a change to the board, sets going has run its course: its motion has ended and no
      // frame has been asked for a while
      await still(page).catch(() => undefined);
      // a tab of Settings leaves less to settle than the window's coming on
      await counts.quiet(page, i ? 300 : 550, 4000).catch(() => undefined);
      const ms = scene.ms ?? WINDOW_MS;
      const name = view ? `${scene.name}, ${view}` : scene.name;
      for (const line of await lookAt(ms)) problems.push(`${name}: ${line}`);
    }

    await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
    await page.waitForFunction(() => !document.body.classList.contains('away'), null, { polling: 50 });
    await scene.close?.(page);
    await still(page);
  }
  assert.strictEqual(problems.length, 0, `\n${problems.join('\n')}\n`);
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('idleScenes ok');
} finally {
  await l.close();
}
