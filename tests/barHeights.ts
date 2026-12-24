// Every control on the selection bar is as tall as the bar's --sb-h says: 38 px on the desktop, 46 px on the phone. It
// walks the selections tests/barGroups.ts does, plus a connector, in both layouts, and then the controls the bar folds
// into ···, and names the control that is off.
import assert from 'node:assert';
import { board, MIXED, SINGLES } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch, settle } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const LAYOUTS = [
  { name: 'desktop', width: 2600, height: 900, bar: 38, phone: false },
  { name: 'phone', width: 390, height: 844, bar: 46, phone: true },
];
const SELECTIONS: [string, string[]][] = [
  ...SINGLES.map((id): [string, string[]] => [id, [id]]),
  ...Object.entries(MIXED),
  ['connector', []],
];
const TOLERANCE = 0.5;

const c = checks();
for (const layout of LAYOUTS) {
  const l = await launch({ boards: [board], open: 'every' });
  const { page } = l;
  // wide enough on the desktop that no group tucks into ···, so every control is there to measure
  await l.app.evaluate(
    ({ BrowserWindow }, { width, height }) => BrowserWindow.getAllWindows()[0]?.setSize(width, height),
    layout,
  );
  await settle(page, { motion: false });
  const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  // --sb-h as the bar computes it, and each visible top-level control's height: the children of each group of each
  // set, and the crop bar's own buttons (or, with `folded`, the children of each group in the open ··· menu), a
  // dropdown by its trigger, leaving out the gap and the label
  const measure = (folded: boolean) =>
    page.evaluate(folded => {
      const bar = document.getElementById('selbar');
      if (!bar?.classList.contains('on')) return null;
      const vis = (e: Element) =>
        e instanceof HTMLElement &&
        e.offsetParent !== null &&
        !e.hasAttribute('hidden') &&
        e.getBoundingClientRect().width > 0;
      const name = (e: Element) =>
        e.tagName.toLowerCase() +
        [...e.classList]
          .filter(k => k !== 'on')
          .map(k => `.${k}`)
          .join('') +
        (e instanceof HTMLElement && e.dataset.sb ? `[${e.dataset.sb}]` : '') +
        (e instanceof HTMLElement && e.dataset.pop ? `[pop=${e.dataset.pop}]` : '');
      const controls: { name: string; height: number }[] = [];
      const tops = folded
        ? [...bar.querySelectorAll('.sb-morebody > .sb-g')]
        : [...bar.children]
            .flatMap(row => [...row.children].filter(e => !e.matches('.sb-plate')))
            .flatMap(k => (k.matches('.sb-set') ? [...k.children] : [k]));
      for (const e of tops.flatMap(k => (k.matches('.sb-g') ? [...k.children] : [k]))) {
        if (!vis(e) || e.matches('.sb-gap, .sb-label')) continue;
        const t = e.matches('.sb-popw') ? e.querySelector(':scope > [data-pop]') : e;
        if (t && vis(t)) controls.push({ name: name(t), height: t.getBoundingClientRect().height });
      }
      return {
        want: parseFloat(getComputedStyle(bar).getPropertyValue('--sb-h')),
        controls,
        rows: bar.querySelectorAll(':scope > .sb-row').length,
        height: bar.getBoundingClientRect().height,
      };
    }, folded);

  const select = async (ids: string[]) => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await frames();
    if (ids.length) await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
    else await page.evaluate(() => window.__fenmyr.selectWire('l1'));
    await frames();
    await quiet(page, { motion: false });
  };

  let tallest = 0;
  const verify = (what: string, got: Awaited<ReturnType<typeof measure>>) => {
    assert.ok(got, `the bar shows nothing for ${what}`);
    assert.ok(got.controls.length, `the bar for ${what} has no controls to measure`);
    // Before --sb-h exists the controls are held to the layout's height, so the failure still shows which are off.
    const want = Number.isFinite(got.want) ? got.want : layout.bar;
    const off = got.controls
      .filter(k => Math.abs(k.height - want) > TOLERANCE)
      .map(k => `${k.name} is ${k.height} px tall, --sb-h is ${got.want} px`);
    if (got.want !== layout.bar) off.unshift(`--sb-h is ${got.want} px, not ${layout.bar} px`);
    assert.ok(!off.length, `${what} on the ${layout.name} bar:\n  ${off.join('\n  ')}`);
    // the desktop bar is its rows, each a panel with 6 px round its controls, and 6 px between them, however many it takes
    if (!layout.phone) {
      const high = got.rows * (12 + want) + (got.rows - 1) * 6;
      assert.ok(
        Math.abs(got.height - high) <= TOLERANCE,
        `${what} takes ${got.rows} rows and is ${got.height} px tall, not ${high}`,
      );
      tallest = Math.max(tallest, got.rows);
    }
  };

  await c.check(`${layout.name}: the app is in its ${layout.phone ? 'phone' : 'desktop'} layout`, async () => {
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('phone')), layout.phone);
  });
  for (const [what, ids] of SELECTIONS) {
    await c.check(`${layout.name}: ${what}`, async () => {
      await select(ids);
      verify(what, await measure(false));
    });
  }
  if (!layout.phone)
    await c.check('desktop: some bar takes more than one row, or the heights above check nothing of them', () => {
      assert.ok(tallest > 1, `the tallest bar has ${tallest} rows`);
    });
  await c.check(`${layout.name}: folded into ···`, async () => {
    // narrow enough that the desktop bar folds too
    if (!layout.phone) {
      await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(900, 800));
      await settle(page, { motion: false });
    }
    await select(MIXED['note+todo+swatch'] ?? []);
    await page.click('#selbar [data-pop="more"]');
    await still(page);
    verify('note+todo+swatch folded into ···', await measure(true));
  });
  await l.close();
}
c.done();
console.log('BAR HEIGHTS OK');
