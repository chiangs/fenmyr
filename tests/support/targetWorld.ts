import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import type { Card, Wire } from '../../src/shared/model.ts';
import { launch } from './launch.ts';
import { buildFlow } from './prototype.ts';
import { quiet } from './settled.ts';

// What tests/processTarget.ts and tests/processTargetCases.ts share: Electron with a process prototype's preview, a copy of the
// client onboarding flow with a target and what people say it takes, the words and numbers read off the Time and Cases views,
// the preview's width, and screenshots (named in the folder TARGET_SHOTS says) for looking at. `claude`: a stand-in Claude Code
// to ask Myra, as launch() has it.
export async function targetWorld({ claude = false }: { claude?: boolean } = {}) {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-target-')));
  const repo = path.join(work, 'acme');
  fs.mkdirSync(repo);
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  const shots = process.env.TARGET_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  const l = await launch({ claude });
  const { page } = l;
  const frame = page.frameLocator('#pr-preview iframe');
  const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
  const text = async (where: Locator) => (await texts(where))[0] ?? '';
  const tab = (name: string) => frame.getByRole('tab', { name, exact: true });
  const click = (where: Locator) => where.dispatchEvent('click');
  const until = async (check: () => Promise<boolean>, what: string) => {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      if (await check().catch(() => false)) return;
      await quiet(page, { motion: false });
    }
    assert.fail(what);
  };
  const headline = frame.locator('[role="tabpanel"] h2');
  const aimLine = frame.locator('[role="tabpanel"] p', { hasText: /^(The target is|Target )/ });
  const planned = frame.locator('section[aria-label="Planned against actual"]');
  const everyCase = frame.locator('section[aria-label^="Every case against"]');
  const timeline = frame.locator('figure[aria-label="Timeline of each step"]');
  const targetBox = frame.getByLabel('It should take, at most');
  const fromBox = frame.getByLabel('It usually takes, from');
  const toBox = frame.getByLabel('It usually takes, to');
  const gap = planned.locator('[aria-live] > div, [aria-live] > p');
  const panel = frame.locator('aside[aria-label="Try a change"]');
  const tries = panel.locator('ol > li');
  const scorecard = frame.locator('section[aria-label="What the changes do"]');
  const WIDE = 1100;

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
              ...[...document.querySelectorAll('[role=tabpanel] > :last-child, aside > div')].map(
                e => e.getBoundingClientRect().bottom,
              ),
            ),
          ) + 12,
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

  const onboarding = JSON.parse(fs.readFileSync('tests/fixtures/flow/onboarding.flow.json', 'utf8'));
  const TARGET = { hours: 168, cards: [] };
  const ACTUAL = { from: 336, to: 504, cards: [] };
  const flowOf = (more: Record<string, unknown>) => `${JSON.stringify({ ...onboarding, ...more }, null, 2)}\n`;

  let made = 0;
  // a board for a process prototype, with the cards and wires it is given, opened and given the flow as a build would write it;
  // the folder of its prototype
  const open = async (flow: string, board: { cards: Card[]; wires: Wire[] } = { cards: [], wires: [] }) => {
    const name = `Onboarding ${++made}`;
    const dir = await page.evaluate(
      async ({ repo, name, board }) => {
        const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react', kind: 'process' });
        await window.Fenmyr.save({
          id: name,
          name,
          folder: 'pf',
          kind: 'prototype',
          proto: { ...proto, device: 'desktop' },
          cards: board.cards,
          wires: board.wires,
          tray: [],
        });
        await window.__fenmyr.refreshBoards();
        return proto.dir;
      },
      { repo, name, board },
    );
    await page.evaluate(id => window.__fenmyr.openBoard(id), name);
    await buildFlow(page, repo, dir, flow, 'Client onboarding');
    return path.join(repo, dir, 'src', 'tweaks.json');
  };
  // the preview built again, as the refresh button does, and shown once the new page is up: the old one still has the words
  const rebuild = async () => {
    const loaded = page.waitForEvent('framenavigated', f => f.url().startsWith('fenmyrpreview:'));
    await page.click('[data-pv="refresh"]');
    await loaded;
    await frame.getByRole('heading', { level: 1, name: 'Client onboarding' }).waitFor({ timeout: 20000 });
  };
  const tweaksOf = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const goTo = async (name: string, ready: Locator) => {
    await click(tab(name));
    await ready.waitFor();
  };
  const setBox = async (box: Locator, value: string, key: 'Enter' | 'Tab' = 'Enter') => {
    await box.focus();
    await box.fill(value);
    await box.press(key);
    await quiet(page, { motion: false });
  };

  // the words and the numbers of the chart of every case: each bar with its words, and its length as a share of its plot
  const bars = () => everyCase.locator('[role="img"]');
  const barWords = () => bars().evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
  const shares = () =>
    bars().evaluateAll(all =>
      all.map(b => {
        const plot = b.parentElement?.getBoundingClientRect().width ?? 1;
        return Math.round((b.getBoundingClientRect().width / plot) * 1000) / 1000;
      }),
    );
  // where the target's dashed line is in the chart, as a share of the plot
  const lineAt = () =>
    everyCase.evaluate(section => {
      const line = section.querySelector('.border-dashed.w-0');
      const plot = line?.parentElement?.getBoundingClientRect();
      const at = line?.getBoundingClientRect();
      return plot && at ? Math.round(((at.left - plot.left) / plot.width) * 1000) / 1000 : null;
    });
  const ticks = () =>
    timeline.evaluate(fig =>
      [...fig.querySelectorAll('span.bg-white')].map(s => s.textContent?.trim()).filter(t => t?.startsWith('Day')),
    );
  const notCovered = () =>
    timeline.evaluate(fig => {
      const labels = [...fig.querySelectorAll('span.bg-white')];
      return labels.every(label => {
        const r = label.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === label;
      });
    });
  const rows = frame.locator('tbody tr');
  const tryOff = async (what: string) => {
    await click(panel.getByRole('button', { name: 'Turn a path off' }));
    const off = frame.getByRole('form', { name: 'Turn a path off' });
    await off.getByLabel('Path to turn off').selectOption({ label: what });
    await click(off.getByRole('button', { name: 'Try this' }));
    await off.waitFor({ state: 'detached' });
  };
  const trySkip = async (what: string) => {
    await click(panel.getByRole('button', { name: 'Skip a step' }));
    const skip = frame.getByRole('form', { name: 'Skip a step' });
    await skip.getByLabel('Step to skip').selectOption({ label: what });
    await click(skip.getByRole('button', { name: 'Try this' }));
    await skip.waitFor({ state: 'detached' });
  };
  const sideways = () => frame.locator('body').evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

  // the project and folder a prototype board goes in, and a window tall enough that a screenshot of the preview has all of it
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
  const close = async () => {
    await l.close();
    fs.rmSync(work, { recursive: true, force: true });
  };
  return {
    l,
    repo,
    page,
    frame,
    texts,
    text,
    tab,
    click,
    until,
    headline,
    aimLine,
    planned,
    everyCase,
    timeline,
    targetBox,
    fromBox,
    toBox,
    gap,
    panel,
    tries,
    scorecard,
    WIDE,
    widthTo,
    shot,
    onboarding,
    TARGET,
    ACTUAL,
    flowOf,
    open,
    rebuild,
    tweaksOf,
    goTo,
    setBox,
    bars,
    barWords,
    shares,
    lineAt,
    ticks,
    notCovered,
    rows,
    tryOff,
    trySkip,
    sideways,
    start,
    close,
  };
}
