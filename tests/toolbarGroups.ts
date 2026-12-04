// A toolbar order saved by the old bottom bar shows the panel in the table's groups and keeps the tools switched off.
// Settings → Layout → Toolbar heads each group's run of tools, and a drag that takes Templates into Draw shows Draw split
// in the list straight away, reaches the panel, and is saved as the person's own order.
import assert from 'node:assert';
import { launch } from './support/launch.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', text: 'A note' };
const bar =
  'pointer note vnote doc todo title coll canvas frame link image audio video swatch shape stamp tpl pen draw icon';
const l = await launch({
  boards: [{ id: 'b', name: 'Bare', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } }],
  open: 'b',
  settings: { toolbar: { order: bar.split(' '), hidden: ['video'] } },
});
try {
  const { page } = l;
  const panel = () =>
    page.$$eval('#tools > [data-add]', bs =>
      bs
        .filter(b => b instanceof HTMLElement && !b.hidden)
        .map(b => `${b.classList.contains('tb-start') ? '| ' : ''}${b.getAttribute('data-add')}`)
        .join(' '),
    );
  const list = () =>
    page.$$eval('#setTbList > *', es =>
      es.map(e => (e.classList.contains('tbe-group') ? `[${e.textContent}]` : e.getAttribute('data-tb'))).join(' '),
    );

  assert.strictEqual(
    await panel(),
    'pointer note vnote doc todo | title coll canvas frame tpl | link image audio swatch | shape stamp pen draw icon',
    'the old bar order shows the table’s groups, and Video stays switched off',
  );

  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="layout"]');
  assert.strictEqual(
    await list(),
    '[Write] pointer note vnote doc todo [Structure] title coll canvas frame tpl [Media] link image audio video swatch [Draw] shape stamp pen draw icon',
    'Settings heads each group’s tools with its name',
  );

  await page.evaluate(() => {
    const L = document.getElementById('setTbList'),
      from = L?.querySelector('[data-tb="tpl"]'),
      to = L?.querySelector('[data-tb="pen"]');
    if (!from || !to) throw new Error('no Templates or Pen row');
    const dataTransfer = new DataTransfer(),
      r = to.getBoundingClientRect();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    to.dispatchEvent(
      new DragEvent('dragover', {
        bubbles: true,
        cancelable: true,
        dataTransfer,
        clientX: r.left + 40,
        clientY: r.top + 2,
      }),
    );
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
  });
  assert.strictEqual(
    await list(),
    '[Write] pointer note vnote doc todo [Structure] title coll canvas frame [Media] link image audio video swatch [Draw] shape stamp [Structure] tpl [Draw] pen draw icon',
    'Templates dropped between Stamps and Pen splits Draw under its own heading',
  );
  const split =
    'pointer note vnote doc todo | title coll canvas frame | link image audio swatch | shape stamp | tpl | pen draw icon';
  await page.waitForFunction(
    want =>
      [...document.querySelectorAll('#tools > [data-add]')]
        .filter(b => b instanceof HTMLElement && !b.hidden)
        .map(b => `${b.classList.contains('tb-start') ? '| ' : ''}${b.getAttribute('data-add')}`)
        .join(' ') === want,
    split,
  );
  assert.strictEqual(await panel(), split, 'the panel takes the order dropped in Settings');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}').toolbar);
  assert.deepStrictEqual(
    saved,
    { order: bar.split(' '), hidden: ['video'], chosen: true },
    'the order is saved as the person’s own, even though it is the old bar order',
  );
  console.log('toolbarGroups: ok');
} finally {
  await l.close();
}
