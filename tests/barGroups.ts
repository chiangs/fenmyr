// Which groups and buttons the selection bar shows for every kind of card, the common mixed selections, a connector
// and the crop bar, held against tests/fixtures/barGroups.json. `node tests/barGroups.ts --write` records them anew;
// the diff of that file is then the change to review. A line is a group as `set/key rank:` and its controls (the rank is
// `-` for a group that never tucks into ···), the name as `name: label '…'`, and a control outside every group as
// `set: …`, or `bar: …` when it is on the bar itself, as the crop bar's three are. tests/barOrder.ts holds the lines to
// the table in src/web/selbar/order.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { board, MIXED, SINGLES } from './support/barSelections.ts';
import { launch, ROOT, settle } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const l = await launch({ boards: [board], open: 'every' });
const { page } = l;
// wide enough that no group tucks into ···, so what shows doesn't hang on how wide each word is
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2600, 900));
await settle(page);
const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

// Each group of the bar as one line, with the set it sits in. A control is its data attributes, its tooltip, its words
// and its state; a dropdown also lists what it holds.
const record = () =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (!bar?.classList.contains('on')) return ['(no bar)'];
    const IGNORE = new Set(['tip', 'for', 'popw']);
    const control = (e: Element): string => {
      const data = Object.entries(e instanceof HTMLElement ? e.dataset : {})
          .filter(([k]) => !IGNORE.has(k))
          .map(([k, v]) => (v ? `${k}=${v}` : k)),
        tip = e.getAttribute('data-tip'),
        name = e.getAttribute('aria-label'),
        words = e.textContent?.replace(/\s+/g, ' ').trim(),
        flags = [
          e.classList.contains('on') && 'on',
          e.hasAttribute('disabled') && 'disabled',
          e.hasAttribute('hidden') && 'hidden',
          e.getAttribute('aria-pressed') === 'true' && 'pressed',
        ].filter(Boolean);
      return [
        e.tagName.toLowerCase(),
        ...data,
        tip && `"${tip}"`,
        name && name !== tip && `name="${name}"`,
        words && `'${words}'`,
        flags.length && `[${flags.join(' ')}]`,
      ]
        .filter(Boolean)
        .join(' ');
    };
    const CONTROLS = 'button, input, .sb-tilt, label.sf-any';
    const part = (e: Element): string => {
      if (e.matches('.sb-popw')) {
        const trig = e.querySelector(':scope > [data-pop]'),
          inside = [...e.querySelectorAll(`:scope > .sb-pop :is(${CONTROLS})`)].map(control);
        return `${trig ? control(trig) : '?'}${e.hasAttribute('hidden') ? ' [hidden]' : ''} { ${inside.join(' ; ')} }`;
      }
      if (e.matches(CONTROLS)) return control(e);
      const inner = [...e.children].map(part).filter(Boolean);
      return inner.length ? inner.join(' ') : e.textContent?.trim() ? `'${e.textContent.trim()}'` : '';
    };
    const inSet = (set: string, e: Element) => {
      if (e.matches('.sb-label')) return `${set}: label '${e.textContent?.trim()}'`;
      if (!e.matches('.sb-g')) return `${set}: ${part(e)}`;
      const at = e instanceof HTMLElement ? e.dataset : null,
        rank = at?.fold ?? '-',
        kind = e.classList.contains('sb-typing') ? ' typing' : '';
      return `${set}/${at?.bar} ${rank}${kind}: ${[...e.children].map(part).join(' ')}`;
    };
    // the sets are in one row or more, and the crop bar's buttons are in the row beside them
    const lines = [...bar.children]
      .flatMap(row => [...row.children].filter(e => !e.matches('.sb-plate')))
      .flatMap(top =>
        top.matches('.sb-set')
          ? [...top.children].map(e => inSet(top instanceof HTMLElement ? (top.dataset.set ?? '?') : '?', e))
          : [`bar: ${part(top)}`],
      );
    const folded = bar.querySelectorAll('.sb-morebody > *').length;
    return folded ? [...lines, `(${folded} folded into ···)`] : lines;
  });

const select = async (ids: string[]) => {
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await frames();
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  await frames();
  await quiet(page, { motion: false });
};

const seen: Record<string, string[]> = {};
for (const id of SINGLES) {
  await select([id]);
  seen[id] = await record();
}
for (const [what, ids] of Object.entries(MIXED)) {
  await select(ids);
  seen[what] = await record();
}

await page.evaluate(() => window.__fenmyr.selectOnly([]));
await page.evaluate(() => window.__fenmyr.selectWire('l1'));
await frames();
seen.connector = await record();
await page.evaluate(() => window.__fenmyr.selectWire('l2'));
await frames();
seen['pinned connector'] = await record();

await select(['image']);
await page.click('#selbar [data-sb="crop"]');
await page.waitForSelector('#selbar [data-crop="done"]');
seen.cropping = await record();
await page.click('#selbar [data-crop="cancel"]');
await frames();

const errors = [...l.errors];
await l.close();

const FILE = path.join(ROOT, 'tests/fixtures/barGroups.json');
if (process.argv.includes('--write')) {
  fs.writeFileSync(FILE, `${JSON.stringify(seen, null, 2)}\n`);
  console.log(`wrote ${FILE}`);
}
const want: unknown = JSON.parse(fs.readFileSync(FILE, 'utf8'));
assert.deepStrictEqual(errors, []);
assert.deepStrictEqual(seen, want, 'the bar shows the groups and buttons it always has');
console.log('BAR GROUPS OK');
