// A page in the preview that is shrunk a little to fit its pane and scrolls is drawn as sharply as one that doesn't scroll.
// The preview used to shrink the frame with a transform, which draws the page at full size and shrinks the picture, so a
// tall tab such as Spec blurred while a short one stayed sharp. It is now zoomed, down to ZOOM_FLOOR: on the booking
// flow's Spec tab at the phone width, which this window shrinks a little, the tabs draw the same with the page scrolling
// and with it not. A zoomed page keeps its scrollbar at its size on screen, so at the desktop width, which this window
// shrinks to under a third, the page's scrollbar takes no more of it than it would at ZOOM_FLOOR.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZOOM_FLOOR } from '../src/web/proto/fit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { buildFlow } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-preview-sharp-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const html = frame.locator('html');
const c = checks();

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  const name = 'Booking';
  const dir = await page.evaluate(
    async ({ repo, name }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: name,
        name,
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      return proto.dir;
    },
    { repo, name },
  );
  await page.evaluate(id => window.__fenmyr.openBoard(id), name);
  const flow = fs.readFileSync('tests/fixtures/flow/booking.flow.json', 'utf8');
  await buildFlow(page, repo, dir, flow, 'Booking a bog walk');
  await page.click('[data-pv-dev] [data-v="phone"]');
  await frame.getByRole('tab', { name: 'Spec', exact: true }).dispatchEvent('click');
  await frame.getByRole('heading', { name: 'People' }).waitFor();
  await quiet(page);

  // the tabs, at the left of the page's head, which neither the scrollbar nor the width it takes moves. Playwright
  // measures an element in a frame zoomed to fit at its full size, so the place is worked out from the frame's own.
  const corner = async () => {
    const shown = await page.locator('#pr-preview iframe').evaluate(f => {
      const r = f.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width };
    });
    const tabs = await frame.getByRole('tablist', { name: 'Views' }).evaluate(t => {
      const r = t.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, page: innerWidth };
    });
    const k = shown.w / tabs.page;
    const clip = { x: shown.x + tabs.x * k, y: shown.y + tabs.y * k, width: tabs.w * k, height: tabs.h * k };
    return page.screenshot({ clip });
  };

  await c.check('the preview is shrunk a little to fit at the phone width', async () => {
    const shown = (await page.locator('.pv-w').textContent()) ?? '';
    const pct = Number(/^390 px · (\d+)%$/.exec(shown)?.[1]);
    assert.ok(pct >= ZOOM_FLOOR * 100 && pct < 100, shown);
  });
  await c.check('the Spec tab scrolls inside the preview', async () => {
    const [high, room] = await html.evaluate(h => [h.scrollHeight, innerHeight]);
    assert.ok(high > room, `the page is ${high} px tall in a frame ${room} px tall`);
  });
  await c.check('its text draws the same with the page scrolling and not', async () => {
    const scrolling = await corner();
    await html.evaluate(h => {
      // the gutter stays, so the page is as wide as when it scrolled
      h.style.scrollbarGutter = 'stable';
      h.style.overflow = 'hidden';
    });
    await quiet(page);
    const still = await corner();
    assert.ok(scrolling.equals(still), 'the page scrolling drew its tabs differently');
    await html.evaluate(h => {
      h.style.overflow = '';
      h.style.scrollbarGutter = '';
    });
  });
  await c.check(
    'at the desktop width, shrunk to under a third, the scrollbar takes no more than at the floor',
    async () => {
      await page.click('[data-pv-dev] [data-v="desktop"]');
      await quiet(page);
      const shown = (await page.locator('.pv-w').textContent()) ?? '';
      assert.ok(Number(/^1280 px · (\d+)%$/.exec(shown)?.[1]) < 34, shown);
      const [inner, client] = await html.evaluate(h => [innerWidth, h.clientWidth]);
      // Chromium's scrollbar on Linux is 15 px on screen, whatever the page's zoom
      const bar = 15;
      assert.ok(
        inner === 1280 && inner - client <= bar / ZOOM_FLOOR + 1,
        `${inner - client} px of ${inner} go to the scrollbar`,
      );
    },
  );
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
