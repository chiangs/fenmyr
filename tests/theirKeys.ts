// A shortcut a person wrote in a card is theirs: it is drawn as they wrote it on every system, Find matches it, and typing
// in the card or renaming it leaves its keys alone. The page spells its own ⌘K as Ctrl+K on Linux and Windows
// (src/web/platform/osWords.ts), and once did the same to people's words, which the next edit then saved (#1308). The boards
// Fenmyr makes, the demo project and the Beta testing board, have their keys spelt for this computer when they are made.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { quiet, rect, still } from './support/settled.ts';
import { worded } from './support/worded.ts';

const BODY = 'Press ⌘K then ⇧⌘G';
const GLYPH = /[⌃⌥⇧⌘]/;
const at = (x: number, y: number, w = 260, h = 140) => ({ x, y, w, h, r: 0 });
const board = {
  id: 'keys',
  name: 'Keys',
  cards: [
    { id: 'n', type: 'note', ...at(0, 0), body: BODY },
    { id: 'l', type: 'checklist', ...at(300, 0), title: 'List', items: [{ t: 'Undo with ⌘Z', done: false }] },
    { id: 'd', type: 'doc', ...at(600, 0, 300, 220), title: 'Doc', body: 'Bold is ⌘B' },
    { id: 'c', type: 'colour', ...at(0, 240, 120, 140), hex: '#c0ffee', name: 'Mint ⌘M' },
  ],
  links: [{ id: 'w', a: 'n', b: 'l', label: 'then ⌥T' }],
  tray: [{ id: 't', type: 'note', ...at(0, 0), body: 'Try ⌘J' }],
  palette: [{ hex: '#c0ffee', name: 'Mint ⌘M' }],
  view: { x: 420, y: 200, z: 0.8 },
};

const c = checks();
const l = await launch({ boards: [board], open: 'keys', claude: true });
const { page } = l;
const text = (selector: string) =>
  page.evaluate(s => document.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '', selector);
const kept = (id: string) => page.evaluate(async i => JSON.stringify(await Fenmyr.load(i)), id);
const blur = async () => {
  await page.evaluate(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
  );
  await quiet(page);
};
// what a person typed has reached the board's file
const typeAtEnd = async (id: string, under: string, words: string) => {
  await page.evaluate(([i, u]) => window.__fenmyr.startEdit(i ?? '', u), [id, under]);
  await page.waitForFunction(i => window.__fenmyr.editing === i, id);
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await blur();
};

try {
  // the feeling board of the demo holds a page of Spotify's, whose errors would count as this page's
  await l.app
    .context()
    .route(/open\.spotify\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  await still(page);

  for (const [what, selector, words] of [
    ['a note', '#cards [data-id="n"] .note-body', BODY],
    ['a checklist item', '#cards [data-id="l"] li span', 'Undo with ⌘Z'],
    ['a wire', '.wire-label[data-wire="w"]', 'then ⌥T'],
    ['a card in Unsorted', '#trayList [data-id="t"]', 'Try ⌘J'],
    ['a card in Layers', '#layers .ly[data-key="c"] .ly-n', 'Mint ⌘M'],
    ['a board colour', '#palette .pal span', 'Mint ⌘M'],
  ] as const)
    await c.check(`${what} is drawn with the keys as they were written`, async () => {
      assert.strictEqual(await text(selector), words);
    });
  await c.check('the copy that follows a drag out of Unsorted reads as the card in it does', async () => {
    const from = await rect(page, '#trayList [data-id="t"]');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 6, from.y + from.height / 2 + 6);
    await still(page);
    assert.strictEqual(await text('body > .tray-item'), 'Try ⌘J');
    // let go over Unsorted, so the card stays in it
    await page.mouse.up();
    await quiet(page);
  });
  await c.check('typing in a note keeps its keys', async () => {
    await typeAtEnd('n', '.note-body', ' x');
    assert.ok((await kept('keys')).includes(`"${BODY} x"`), await kept('keys'));
  });
  await c.check('typing in a checklist item keeps its keys', async () => {
    await typeAtEnd('l', 'li span', ' x');
    assert.ok((await kept('keys')).includes('"Undo with ⌘Z x"'), await kept('keys'));
  });
  await c.check('a document’s page draws its keys as they were written, and typing in it keeps them', async () => {
    await page.locator('#cards [data-id="d"]').dblclick({ position: { x: 12, y: 15 } });
    await page.waitForSelector('#docview.on .dv-prose p');
    await still(page);
    assert.strictEqual(await text('#docview .dv-prose p'), 'Bold is ⌘B');
    await page.locator('#docview .dv-prose p').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' x');
    await quiet(page);
    assert.ok((await kept('keys')).includes('Bold is ⌘B x'), await kept('keys'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#docview.on'));
    await quiet(page);
  });
  await c.check('opening a layer’s name and leaving it keeps the card’s name', async () => {
    const name = '#layers .ly[data-key="c"] .ly-n';
    await page.dblclick(name);
    await page.waitForSelector(`${name}[contenteditable="true"]`);
    await page.keyboard.press('Enter');
    await quiet(page);
    const saved = JSON.parse(await kept('keys'));
    assert.strictEqual(saved.cards.find((x: { id: string }) => x.id === 'c').name, 'Mint ⌘M');
  });

  await c.check('Find matches the keys a note draws', async () => {
    await page.keyboard.press('Control+f');
    await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await still(page);
    await page.fill('#mcInput', '/find ⇧⌘g');
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.querySelector('#cards .card.find-cur'));
    assert.strictEqual(
      await page.evaluate(() => document.querySelector<HTMLElement>('#cards .card.find-cur')?.dataset.id),
      'n',
    );
    assert.match(await text('#cards .card.find-cur'), /⇧⌘G/);
    await page.keyboard.press('Escape');
    await quiet(page);
  });

  await c.check('in the chat the person’s line keeps its keys, and Myra’s are spelt for this computer', async () => {
    await page.evaluate(async () => {
      window.Fenmyr.ask = async () => JSON.stringify({ say: 'Use ⌘K for that, or `⌥T`' });
      await window.__fenmyr.ask('What does ⌘K do?');
    });
    await quiet(page);
    const said = await page.evaluate(() =>
      [...document.querySelectorAll('.mc-msg')].map(e => ({ me: e.matches('.me'), text: e.textContent ?? '' })),
    );
    assert.ok(
      said.some(m => m.me && m.text.includes('What does ⌘K do?')),
      JSON.stringify(said),
    );
    const hers = `Use ${await worded(page, '⌘K')} for that, or ${await worded(page, '⌥T')}`;
    assert.ok(
      said.some(m => !m.me && m.text.includes(hers)),
      JSON.stringify(said),
    );
  });

  await c.check('a tool’s tip still spells its key for this computer', async () => {
    const tips = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-tip]')].map(e => e.dataset.tip ?? ''),
    );
    assert.ok(tips.includes(await worded(page, 'Templates · ⌥T')), 'the Templates tool is there');
    if (process.platform !== 'darwin')
      assert.deepStrictEqual(
        tips.filter(t => GLYPH.test(t)),
        [],
      );
  });

  // on a Mac the keys are drawn as they are stored, so there is nothing to spell
  if (process.platform !== 'darwin') {
    await c.check('the Beta testing board is made with this computer’s keys', async () => {
      const made = await page.evaluate(async () => {
        const id = window.__fenmyr.curBoard().id;
        const entry = window.__fenmyr.templateEntries().find(t => t.name === 'Beta testing');
        if (!entry) throw new Error('Templates has no Beta testing');
        await window.__fenmyr.runTemplate(entry);
        return id;
      });
      await page.waitForFunction(id => window.__fenmyr.curBoard().id !== id, made);
      await quiet(page);
      const words = await kept(await page.evaluate(() => window.__fenmyr.curBoard().id));
      assert.match(words, /Undo something \(Ctrl\+Z\)/);
      assert.doesNotMatch(words, GLYPH);
    });
    await c.check('the demo project is made with this computer’s keys', async () => {
      const project = await page.evaluate(() => window.__fenmyr.addDemoProject());
      assert.ok(project, 'the demo is added');
      await quiet(page);
      const { boards, folders } = await stored(page),
        here = folders.filter(f => f.project === project).map(f => f.id),
        all = await Promise.all(boards.filter(b => b.folder && here.includes(b.folder)).map(b => kept(b.id)));
      assert.ok(all.length > 5, `its boards were read, not ${all.length}`);
      assert.match(all.join('\n'), /Templates \(Alt\+T\)/);
      assert.deepStrictEqual(
        all.filter(b => GLYPH.test(b)).map(b => JSON.parse(b).name),
        [],
      );
    });
  }

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('THEIR KEYS OK');
} finally {
  await l.close();
}
