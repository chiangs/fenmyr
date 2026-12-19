// What the tests of the Simulate tab share: a process prototype of the AI pilot ideas flow opened in the preview, what the engine
// gives for its 100 runs (to say what the page should show), the page's parts by what they are, a way to set the preview's width
// and to see that nothing sticks out or lies over another, a watch on what the page does while it works the runs out (how long
// it is held up, what the status line says and when), and screenshots into the folder SIM_SHOTS names.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { barsOf } from '../../src/kit/process/views/simBars.ts';
import { doneAll } from '../../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../../src/kit/process/views/simFigures.ts';
import { linesOf } from '../../src/kit/process/views/simLines.ts';
import { sayOf } from '../../src/kit/process/views/simWords.ts';
import type { Card } from '../../src/shared/model.ts';
import { launch } from './launch.ts';
import { buildFlow, sayAllRight } from './prototype.ts';
import { readFlow } from './readFlow.ts';
import { quiet } from './settled.ts';

export const WIDE = 1100;
export const PHONE = 375;

export const need = <T>(x: T | undefined): T => {
  if (x === undefined) assert.fail('nothing worked out');
  return x;
};
export const raw = (name: string) => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));

// what the page keeps of how it was worked out: the longest the page was held up (the longest gap between two timers set for no
// time at all, which a page that is free keeps to a few ms), the longest it took to work a changed flow out, the tasks the
// browser calls long, what the status line said, what was on the page while the runs were going, and each count line written
type Seen = {
  gap: number;
  work: number;
  long: number;
  status: string[];
  again: string[];
  loading: number;
  counts: string[];
};
declare global {
  interface Window {
    __sim?: Seen;
  }
}

export async function simWorld() {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-simulate-')));
  const repo = path.join(work, 'acme');
  fs.mkdirSync(repo);
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  const shots = process.env.SIM_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  const l = await launch();
  const { page } = l;
  const frame = page.frameLocator('#pr-preview iframe');
  const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
  const text = async (where: Locator) => (await texts(where))[0] ?? '';
  const tab = (name: string) => frame.getByRole('tab', { name, exact: true });
  const click = (where: Locator) => where.dispatchEvent('click');
  const until = async (check: () => Promise<boolean>, what: string, ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check().catch(() => false)) return;
      await quiet(page, { motion: false });
    }
    assert.fail(what);
  };

  // The preview's frame at a width, dragged from its handle as a person does (see tests/processTry.ts).
  const widthNow = () => page.locator('.pv-frame').evaluate(f => Number.parseFloat(f.style.width));
  const widthTo = async (target: number) => {
    for (let i = 0; i < 5; i++) {
      const now = await widthNow();
      if (Math.abs(now - target) <= 1) break;
      const handle = await page.locator('.pv-handle').boundingBox();
      const shown = await page.locator('.pv-frame').boundingBox();
      assert.ok(handle && shown, 'the preview has a handle to drag its width');
      const x = handle.x + handle.width / 2;
      const y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + ((target - now) * shown.width) / now, y, { steps: 6 });
      await page.mouse.up();
    }
    assert.ok(Math.abs((await widthNow()) - target) <= 1, `the preview is not ${target} px wide`);
    const inside = () => frame.locator('body').evaluate(() => window.innerWidth);
    await until(
      async () => Math.abs((await inside()) - target) <= 1,
      `the page inside the preview is not ${target} px wide`,
    );
    // a chart is drawn at the width it is given a frame after the page is narrowed
    await until(
      () =>
        frame
          .locator('body')
          .evaluate(() =>
            [...document.querySelectorAll('svg[role="img"]')].every(
              svg => svg.getBoundingClientRect().width <= (svg.parentElement?.clientWidth ?? 0) + 0.5,
            ),
          ),
      `the charts are not drawn at ${target} px`,
    );
  };

  // For looking at: the preview over the whole of a tall window, where 1100 px is not scaled down to fit its pane, cut to the
  // height of what it shows
  const shot = async (name: string) => {
    if (!shots) return;
    const pane = page.locator('#pr-preview');
    await pane.evaluate(el => {
      Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '99999', background: 'white' });
      const only = document.createElement('style');
      only.id = 'only-preview';
      only.textContent =
        'body * { visibility: hidden !important } #pr-preview, #pr-preview * { visibility: visible !important }';
      document.head.append(only);
    });
    await quiet(page, { motion: false });
    const box = await page.locator('.pv-frame').boundingBox();
    assert.ok(box, 'the preview has a frame');
    const content = await frame
      .locator('body')
      .evaluate(
        () =>
          Math.ceil(
            Math.max(
              ...[...document.querySelectorAll('[role="tabpanel"] > *, aside > *')].map(
                el => el.getBoundingClientRect().bottom,
              ),
            ),
          ) + 24,
      );
    await page.screenshot({
      path: path.join(shots, `${name}.png`),
      clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, content) },
    });
    await pane.evaluate(el => {
      el.removeAttribute('style');
      document.getElementById('only-preview')?.remove();
    });
    await quiet(page, { motion: false });
  };

  // a board for a process prototype, opened and given the flow as a build would write it, with every reading of it said to be
  // right unless `asks`, so Simulate runs at once, and said again of a flow the test writes there before `rebuild`
  let made = 0;
  const saidRight = new Set<string>();
  const open = async (flow: unknown, heading: string, cards: Card[] = [], asks = false) => {
    const name = `Pilots ${++made}`;
    const dir = await page.evaluate(
      async ({ repo, name, cards }) => {
        const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react', kind: 'process' });
        await window.Fenmyr.save({
          id: name,
          name,
          folder: 'pf',
          kind: 'prototype',
          proto: { ...proto, device: 'desktop' },
          cards,
          wires: [],
          tray: [],
        });
        await window.__fenmyr.refreshBoards();
        return proto.dir;
      },
      { repo, name, cards },
    );
    await page.evaluate(id => window.__fenmyr.openBoard(id), name);
    if (!asks) saidRight.add(dir);
    await buildFlow(page, repo, dir, `${JSON.stringify(flow, null, 2)}\n`, heading, !asks);
    return {
      board: name,
      flowFile: path.join(repo, dir, 'src', 'flow.json'),
      tweaks: path.join(repo, dir, 'src', 'tweaks.json'),
    };
  };
  // the preview built again, as the refresh button does, and shown once the new page is up: the old one still has the words
  const rebuild = async (heading: string) => {
    for (const dir of saidRight) sayAllRight(repo, dir, fs.readFileSync(path.join(repo, dir, 'src', 'flow.json')));
    const loaded = page.waitForEvent('framenavigated', f => f.url().startsWith('fenmyrpreview:'));
    await page.click('[data-pv="refresh"]');
    await loaded;
    await frame.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 20000 });
  };
  // a board opened before, shown once its preview is up
  const reopen = async (id: string, heading: string) => {
    const loaded = page.waitForEvent('framenavigated', f => f.url().startsWith('fenmyrpreview:'));
    await page.evaluate(to => window.__fenmyr.openBoard(to), id);
    await loaded;
    await frame.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 20000 });
  };
  const tweaksOf = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
  // a box typed in and left, by Enter or by Tab
  const setBox = async (box: Locator, value: string, key: 'Enter' | 'Tab' = 'Enter') => {
    await box.focus();
    await box.fill(value);
    await box.press(key);
    await quiet(page, { motion: false });
  };
  // the project and folder a prototype board goes in, and a window tall enough that a screenshot has all of the preview
  const start = async () => {
    await page.evaluate(async repo => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
    }, repo);
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1500, 2600));
  };

  // What the engine gives for the pilots flow, as Simulate works it out, and what the page should say of it
  const pilots = readFlow(raw('pilots'));
  const given = need(doneAll(pilots));
  const end = defaultEnd(given);
  const said = sayOf(given);
  const figures = need(figuresOf(given, end));
  const bars = need(barsOf(given, end, figures.unit));
  const lines = linesOf(given);

  // the page, by what it is
  const panel = frame.locator('[role="tabpanel"]');
  const headline = panel.locator('h2');
  // the note that says changes are being tried is not Simulate's own words
  const prose = panel.locator('p:not([role="status"]):not(.sr-only):not(.bg-blue-50)');
  const cards = frame.locator('ul[aria-label="Figures"] > li');
  // the words of each card, without the numbers along its strip of dots, whose words are its text alternative
  const cardTexts = () =>
    cards.evaluateAll(all =>
      all.map(li =>
        [...li.children]
          .flatMap(k => (k instanceof HTMLElement && !k.querySelector('svg') ? [k.innerText] : []))
          .join(' '),
      ),
    );
  const waiting = frame.locator('section[aria-label="Ideas waiting, week by week"]');
  const how = frame.locator('section[aria-label="How long it takes"]');
  const assumes = frame.locator('aside[aria-label="What this assumes"]');
  const busy = frame.locator('[aria-busy="true"]');
  const again = frame.getByText('Working it out again…');
  const loading = frame.getByText('Working out the runs…');

  const sideways = () => frame.locator('body').evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  // what sticks out past the right of the page or the left of it, other than text hidden for a screen reader
  const outside = () =>
    frame.locator('body').evaluate(() =>
      [...document.querySelectorAll('[role="tabpanel"] *, aside *')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return !el.closest('.sr-only') && r.width > 0 && (r.right > window.innerWidth + 0.5 || r.left < -0.5);
        })
        .map(el => `${el.tagName} ${el.textContent?.trim().slice(0, 24) ?? ''}`),
    );
  // the boxes of what is on the page, to see that none lies over another
  const boxes = (where: Locator) =>
    where.evaluateAll(all =>
      all.map(el => {
        const r = el.getBoundingClientRect();
        const id = el.textContent?.trim().slice(0, 24) ?? '';
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, id };
      }),
    );
  const overlapping = (list: Awaited<ReturnType<typeof boxes>>) =>
    list.flatMap((a, i) =>
      list
        .slice(i + 1)
        .filter(
          b => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5,
        )
        .map(b => `${a.id} and ${b.id}`),
    );
  const parts =
    '[role="tabpanel"] h2, [role="tabpanel"] select, ul[aria-label="Figures"] > li, section[aria-label], aside[aria-label="What this assumes"]';
  const apartOnPage = () => boxes(frame.locator(parts)).then(overlapping);

  const watch = () =>
    frame.locator('body').evaluate(() => {
      const seen: Seen = { gap: 0, work: 0, long: 0, status: [], again: [], loading: 0, counts: [] };
      window.__sim = seen;
      new PerformanceObserver(list => {
        seen.long += list.getEntries().length;
      }).observe({ type: 'longtask' });
      let at = performance.now();
      const tick = () => {
        const now = performance.now();
        seen.gap = Math.max(seen.gap, now - at);
        at = now;
        setTimeout(tick, 0);
      };
      tick();
      let last = '';
      let since: number | undefined;
      new MutationObserver(() => {
        const now = document.querySelector('[role="tabpanel"] p[role="status"]')?.textContent ?? '';
        if (now !== last && now !== '') seen.status.push(now);
        last = now;
        const h = document.querySelector('[role="tabpanel"] h2')?.textContent ?? '';
        const all = document.querySelector('[role="tabpanel"]')?.textContent ?? '';
        if (all.includes('Working it out again…')) {
          seen.again.push(h);
          since ??= performance.now();
        } else if (since !== undefined) {
          seen.work = Math.max(seen.work, performance.now() - since);
          since = undefined;
        }
        if (all.includes('Working out the runs…')) seen.loading++;
        for (const p of document.querySelectorAll('[role="tabpanel"] p:not([role="status"])')) {
          const t = p.textContent ?? '';
          if (t.includes('made-up') && seen.counts.at(-1) !== t) seen.counts.push(t);
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    });
  const seenNow = async () => {
    const got = await frame.locator('body').evaluate(() => window.__sim);
    assert.ok(got, 'the page is being watched');
    return got;
  };
  const resetGap = () =>
    frame.locator('body').evaluate(() => {
      if (window.__sim) Object.assign(window.__sim, { gap: 0, work: 0 });
    });
  // a control moved in Fenmyr's bar above the preview, as the page is told of it
  const control = (values: Record<string, unknown>) =>
    page.evaluate(v => {
      const win = document.querySelector<HTMLIFrameElement>('#pr-preview iframe')?.contentWindow;
      win?.postMessage({ fenmyrTweaks: v }, '*');
    }, values);

  // what the page should say of a result, once it is done: its headline, line, count, figures and the bars' words
  const figureTexts = (f: typeof figures) =>
    f.cards.map(card => [card.label, card.range, card.note, card.middle].filter(t => t !== '').join(' '));
  const expectPage = async (d: typeof given, why: string) => {
    const e = defaultEnd(d);
    const f = need(figuresOf(d, e));
    const w = sayOf(d);
    await headline.filter({ hasText: w.headline }).waitFor({ timeout: 30000 });
    await busy.waitFor({ state: 'detached', timeout: 30000 });
    assert.strictEqual(await text(headline), w.headline, `${why}: headline`);
    const got = await texts(prose);
    assert.strictEqual(got[0], w.line, `${why}: the line under it`);
    assert.strictEqual(got[1], w.count, `${why}: the count`);
    assert.deepStrictEqual(await cardTexts(), figureTexts(f), `${why}: the figures`);
    assert.strictEqual(await text(how.locator('p').last()), need(barsOf(d, e, f.unit)).said, `${why}: the bars said`);
  };

  const close = async () => {
    await l.close();
    fs.rmSync(work, { recursive: true, force: true });
  };
  return {
    l,
    page,
    frame,
    texts,
    text,
    tab,
    click,
    until,
    widthTo,
    shot,
    open,
    rebuild,
    reopen,
    tweaksOf,
    setBox,
    start,
    pilots,
    given,
    end,
    said,
    figures,
    bars,
    lines,
    panel,
    headline,
    prose,
    cards,
    cardTexts,
    waiting,
    how,
    assumes,
    busy,
    again,
    loading,
    sideways,
    outside,
    boxes,
    overlapping,
    apartOnPage,
    watch,
    seenNow,
    resetGap,
    control,
    figureTexts,
    expectPage,
    close,
  };
}
