// Myra's button and her floating chat are frosted glass on a desktop: a blur of the board behind them and a tinted fill
// over it, with no fill on the element itself. They are solid where the board is not behind them (the chat docked on a
// prototype board, everything on a phone), where the theme shows glass solid (Clear until Panels is set to Glass) and where it
// is raised (Default, Midsummer, Polar Night and Fog, which draw no glass). Soft ink on the glass is the glass ink.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 40, y: 40, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' };
const plain = { id: 'plain', name: 'Plain', cards: [note], links: [], tray: [] };
const { work, repo } = freshRepo('fenmyr-myra-glass-');

// what draws an element: the blur layer behind it, how much of its tinted fill layer shows, and the element's own fill
const paint = (page: Page, id: string) =>
  page.evaluate(id => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`no #${id}`);
    const alpha = (css: string) => window.__paint(css)[3] ?? 0;
    return {
      glass: el.classList.contains('vitre'),
      blur: getComputedStyle(el, '::before').backdropFilter.includes('blur'),
      layer: alpha(getComputedStyle(el, '::after').backgroundColor),
      own: alpha(getComputedStyle(el).backgroundColor),
    };
  }, id);

const isGlass = async (page: Page, id: string, why: string) => {
  const p = await paint(page, id);
  assert.ok(p.glass && p.blur, `${why}: #${id} blurs the board behind it (${JSON.stringify(p)})`);
  assert.ok(p.layer > 0 && p.layer < 1, `${why}: its fill lets the board through (${p.layer})`);
  assert.strictEqual(p.own, 0, `${why}: the element itself has no fill`);
};
const isSolid = async (page: Page, id: string, why: string) => {
  const p = await paint(page, id);
  assert.ok(!p.blur, `${why}: #${id} blurs nothing (${JSON.stringify(p)})`);
  assert.ok(p.own === 1 || p.layer === 1, `${why}: and is opaque (${JSON.stringify(p)})`);
};
const chat = async (page: Page, open: boolean) => {
  await page.click(open ? '#mPill' : '#mcClose');
  await page.waitForFunction(o => !!document.getElementById('myra')?.classList.contains('chat') === o, open);
  await still(page);
};
const colour = (page: Page, selector: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no ${sel}`);
    return window.__paint(getComputedStyle(el).color).join();
  }, selector);

// Clear with Panels set to Glass, which is the glass a look can still show
const l = await launch({
  boards: [plain],
  open: 'plain',
  settings: { theme: 'light', lightTheme: 'clear', glassPanels: true },
});
const { page, app } = l;
try {
  await installPaint(page);
  await still(page);
  await isGlass(page, 'mPill', 'her button');

  await chat(page, true);
  await isGlass(page, 'mChat', 'her chat');
  const ink = await page.evaluate(() =>
    window.__paint(getComputedStyle(document.body).getPropertyValue('--ink')).join(),
  );
  assert.strictEqual(await colour(page, '#mcStatus'), ink, 'the header status reads the glass ink, not soft ink');
  assert.strictEqual(await colour(page, '#mPill .m-ask'), ink, 'and so does the words on her button');
  await chat(page, false);

  // a phone has no board behind its panels
  const size = async (w: number) => {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]?.setSize(w, 900), w);
    await page.waitForFunction(w => innerWidth === w, w);
    await still(page);
  };
  await size(600);
  assert.ok(await page.evaluate(() => document.body.classList.contains('phone')), 'a narrow window is a phone');
  await isSolid(page, 'mChat', 'a phone');
  await size(1440);

  // her chat docked on a prototype board has its own panel, and comes back as glass on a plain board
  await openPrototype(page, repo);
  await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
  await still(page);
  await isSolid(page, 'mChat', 'docked on a prototype board');
  assert.ok(!(await paint(page, 'mChat')).glass, 'the dock takes the glass off her chat');
  await page.evaluate(() => window.__fenmyr.openBoard('plain'));
  await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'plain');
  await still(page);
  await isGlass(page, 'mPill', 'her button on a plain board again');
  await chat(page, true);
  await isGlass(page, 'mChat', 'her chat on a plain board again');
} finally {
  await l.close();
}

// a raised look draws her button and her chat opaque, in the panel colour, with nothing blurred
const raised = await launch({ boards: [plain], open: 'plain', settings: { theme: 'light' } });
try {
  await installPaint(raised.page);
  await still(raised.page);
  await isSolid(raised.page, 'mPill', 'Default, raised');
  await chat(raised.page, true);
  await isSolid(raised.page, 'mChat', 'Default, raised');
} finally {
  await raised.close();
}

// Clear shows glass solid
const clear = await launch({ boards: [plain], open: 'plain', settings: { theme: 'light', lightTheme: 'clear' } });
try {
  await installPaint(clear.page);
  await still(clear.page);
  await isSolid(clear.page, 'mPill', 'Clear');
  await chat(clear.page, true);
  await isSolid(clear.page, 'mChat', 'Clear');
} finally {
  await clear.close();
}
fs.rmSync(work, { recursive: true, force: true });
console.log('MYRA GLASS OK');
