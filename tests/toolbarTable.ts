import assert from 'node:assert';
import { TOOLBAR, toolbarOf } from '../src/web/ui/toolbarTable.ts';
import { launch, settle } from './support/launch.ts';

const t = (id: string, priority?: number) => ({ id, label: id, icon: id, priority });
const ids = (xs: readonly { id: string }[]) => xs.map(x => x.id);

const grouped = toolbarOf(['a', t('x'), t('y'), 'b', t('z')]);
assert.deepStrictEqual(
  grouped.tools.map(x => `${x.group}/${x.id}`),
  ['a/x', 'a/y', 'b/z'],
  'the tools come in line order, each in the group above its line',
);
assert.deepStrictEqual(ids(toolbarOf(['a', t('y'), t('x')]).tools), ['y', 'x'], 'moving a line moves the tool');
assert.strictEqual(grouped.tool('y')?.group, 'a', 'y starts in a');
assert.strictEqual(
  toolbarOf(['a', t('x'), 'b', t('y'), t('z')]).tool('y')?.group,
  'b',
  'moving its line under another name moves the tool to that group',
);
assert.strictEqual(grouped.tool('nope'), undefined, 'an id the table does not have is not a tool');

assert.throws(() => toolbarOf(['a', t('x'), t('x')]), /"x"/, 'an id twice names the id');
assert.throws(() => toolbarOf(['a', 'b', t('x')]), /"a"/, 'a group with no tools names the group');
assert.throws(() => toolbarOf(['a', t('x'), 'b']), /"b"/, 'a last group with no tools names the group');
assert.throws(() => toolbarOf(['a', t('x'), 'a', t('y')]), /"a"/, 'a group named twice names the group');

const plain = toolbarOf(['a', t('x'), t('y'), t('z')]);
assert.deepStrictEqual(plain.tuckOrder(['x', 'y', 'z']), ['z', 'y', 'x'], 'with no priority the last tucks first');
assert.deepStrictEqual(plain.tuckOrder(['z', 'x', 'y']), ['y', 'x', 'z'], 'a personal order tucks from its own end');
assert.deepStrictEqual(plain.tuckOrder(['x', 'z']), ['z', 'x'], 'a switched-off tool is not in the bar');
assert.deepStrictEqual(
  toolbarOf(['a', t('x', -1), t('y'), t('z')]).tuckOrder(['x', 'y', 'z']),
  ['x', 'z', 'y'],
  'a lower priority tucks before the rest, which tuck from the end',
);
assert.deepStrictEqual(
  toolbarOf(['a', t('x'), t('y'), t('z', 1)]).tuckOrder(['x', 'y', 'z']),
  ['y', 'x', 'z'],
  'a higher priority stays after the rest',
);
assert.deepStrictEqual(
  toolbarOf(['a', t('x', 1), t('y', 1), t('z')]).tuckOrder(['x', 'y', 'z']),
  ['z', 'y', 'x'],
  'tools of equal priority tuck from the end',
);

const before = toolbarOf(['a', t('x'), t('y'), 'b', t('z')]),
  after = toolbarOf(['a', t('x', 1), t('z'), 'b', t('y')]);
assert.deepStrictEqual(ids(before.tools), ['x', 'y', 'z']);
assert.deepStrictEqual(ids(after.tools), ['x', 'z', 'y'], 'the lines moved, so the bar did');
assert.deepStrictEqual([before.tool('z')?.group, after.tool('z')?.group], ['b', 'a'], 'z moved to the group above it');
assert.deepStrictEqual(before.tuckOrder(ids(before.tools)), ['z', 'y', 'x']);
assert.deepStrictEqual(after.tuckOrder(ids(after.tools)), ['y', 'z', 'x'], 'x was given priority, so it tucks last');

const runs = toolbarOf(['a', t('x'), t('y'), 'b', t('z')]);
assert.deepStrictEqual(runs.starts(['x', 'y', 'z']), ['z'], 'a tool after another group’s starts a row');
assert.deepStrictEqual(
  runs.starts(['x', 'z', 'y']),
  ['z', 'y'],
  'a personal order starts a row at each change of group',
);
assert.strictEqual(runs.rows(['x', 'y', 'z'], 5, false), 2, 'each group fills rows of its own');
assert.strictEqual(runs.rows(['x', 'y', 'z'], 1, false), 3, 'one column holds a tool a row');
assert.strictEqual(runs.rows(['x', 'y', 'z'], 5, true), 2, '··· takes the cell after the last tool');
assert.strictEqual(runs.rows(['x', 'y', 'z'], 1, true), 4, '··· takes a row of its own after a full one');
assert.strictEqual(runs.rows(['x', 'z', 'y'], 5, false), 3, 'a group a personal order splits fills a row a run');

const shipped = ids(TOOLBAR.tools);
assert.deepStrictEqual([...TOOLBAR.tuckOrder(shipped)].sort(), [...shipped].sort(), 'every tool tucks once');

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', text: 'A note' },
  bare = { id: 'b', name: 'Bare', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };
// Icon size had a Large, so a person who chose it has tbSize 'l' saved
const l = await launch({ boards: [bare], open: 'b', settings: { tbSize: 'l' } });
const { page, app } = l;

const toolsOf = (born: string | null) =>
  page.evaluate(html => {
    const box = document.createElement('div');
    box.innerHTML = html ?? document.getElementById('tools')?.innerHTML ?? '';
    return [...box.querySelectorAll<HTMLElement>(':scope > [data-add]')].map(b => {
      const svg = b.querySelector('svg');
      return {
        id: b.dataset.add ?? '',
        tip: b.dataset.tip ?? '',
        aria: b.getAttribute('aria-label'),
        icon: svg?.dataset.ico ?? '',
        drawn: !!svg?.classList.contains('ico') && svg.innerHTML !== '',
        on: b.classList.contains('on'),
        pressed: b.getAttribute('aria-pressed'),
        hidden: b.hidden,
        inactive: b.getAttribute('aria-disabled') === 'true',
      };
    });
  }, born);

try {
  await app.context().addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () =>
      Reflect.set(window, 'toolsBorn', document.getElementById('tools')?.innerHTML),
    );
  });
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await settle(page);
  const markup: unknown = await page.evaluate(() => Reflect.get(window, 'toolsBorn'));
  assert.strictEqual(typeof markup, 'string', 'the bar has its buttons by the time the page has loaded');
  const known = await page.evaluate(
    names => names.map(n => window.iconKnown(n)),
    TOOLBAR.tools.map(tool => tool.icon),
  );
  for (const [when, buttons] of [
    ['when built', await toolsOf(typeof markup === 'string' ? markup : null)],
    ['once settled', await toolsOf(null)],
  ] as const) {
    assert.deepStrictEqual(
      buttons.map(b => b.id),
      shipped,
      `${when}: every row has a button and every button a row, in the table’s order`,
    );
    TOOLBAR.tools.forEach((tool, i) => {
      const b = buttons[i],
        who = `${when}: ${tool.id}`;
      assert.ok(b, `${who} has a button`);
      // a tool that needs a vault is in the bar all the same: once the app has settled, with none connected, it is
      // inactive and its tooltip says so
      const waiting = when === 'once settled' && tool.needs === 'vault';
      assert.strictEqual(b.inactive, waiting, `${who}: only a tool still waiting on a vault is inactive`);
      if (waiting) {
        assert.strictEqual(
          b.tip,
          `${tool.label}: no vault connected`,
          `${who}: its tooltip is its name and its reason`,
        );
      } else if (tool.key) {
        assert.ok(b.tip.startsWith(`${tool.label} · `), `${who}: the tooltip is its name, then its key`);
        assert.ok(b.tip.endsWith(tool.key.slice(-1)), `${who}: the tooltip ends with its key`);
      } else assert.strictEqual(b.tip, tool.label, `${who}: with no key the tooltip is its name`);
      assert.strictEqual(
        b.aria,
        waiting ? b.tip : (tool.aria ?? b.tip),
        `${who}: a screen reader hears its aria text, or else the tooltip`,
      );
      assert.strictEqual(b.icon, tool.icon, `${who}: it shows its icon`);
      assert.ok(known[i] && b.drawn, `${who}: its icon is drawn`);
      assert.strictEqual(b.on, !!tool.lit, `${who}: it starts lit only when its row says so`);
      assert.strictEqual(
        b.pressed,
        tool.toggle ? 'false' : null,
        `${who}: it reads as pressed only when its row says so`,
      );
      assert.strictEqual(b.hidden, false, `${who}: every tool shows, a tool that needs a vault too`);
    });
  }

  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="layout"]');
  const listed = await page.$$eval('#setTbList .tbe-row', rows =>
    rows.map(r => [r.getAttribute('data-tb'), r.querySelector('.tbe-name')?.textContent]),
  );
  assert.deepStrictEqual(
    listed,
    TOOLBAR.tools.map(tool => [tool.id, tool.label]),
    'Settings lists every tool in the bar’s order under its name',
  );
  assert.deepStrictEqual(
    await page.evaluate(() => {
      const b = document.querySelector('#tools [data-add="note"]')?.getBoundingClientRect();
      return {
        tb: document.body.dataset.tb,
        chosen: document.querySelector('[data-seg="tbSize"] [aria-checked="true"]')?.textContent,
        button: [b?.width, b?.height],
      };
    }),
    { tb: 'm', chosen: 'Default', button: [40, 38] },
    'a saved Large opens as Default, with Default chosen and the tools at its size',
  );
  await page.click('#setClose');
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

// Each tool after one of another group takes a row of its own, so a short window tucks some, for rows, not width.
// Vault note is off, as with no vault connected its row in ··· says so after its name.
const order = 'pointer title link shape note coll image stamp doc canvas audio tpl todo frame video pen swatch draw';
const own = await launch({
  boards: [bare],
  open: 'b',
  settings: { toolbar: { order: order.split(' '), hidden: ['vnote'] } },
});
try {
  await own.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1280, 560));
  await settle(own.page, { motion: false });
  const bar = await own.page.$$eval('#tools > [data-add]', bs =>
    bs
      .filter(b => b instanceof HTMLElement && !b.hidden)
      .map(b => [b.getAttribute('data-add') ?? '', b.classList.contains('tb-over')] as const),
  );
  const tucked = bar.filter(([, over]) => over).map(([id]) => id);
  assert.ok(tucked.length > 0, 'at 1280 × 560 some tools tuck into ···');
  assert.deepStrictEqual(
    [...tucked].sort(),
    TOOLBAR.tuckOrder(bar.map(([id]) => id))
      .slice(0, tucked.length)
      .sort(),
    'the tools that tuck are the first in the tuck order',
  );
  await own.page.click('#tbMore');
  const menu = await own.page.$$eval('#rowMenu .tbm-row span', spans => spans.map(sp => sp.textContent));
  assert.deepStrictEqual(
    menu,
    bar.filter(([, over]) => over).map(([id]) => TOOLBAR.tool(id)?.label),
    '··· names the tucked tools by the table, in the bar’s order',
  );
  assert.deepStrictEqual(own.errors, [], 'no errors on the page');
  console.log('toolbarTable: ok');
} finally {
  await own.close();
}
