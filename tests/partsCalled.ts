// What each screen calls a card is read from the card-type table's parts (tests/cardParts.ts is the table itself): the
// Layers list, the chip that says what Myra sees, the text of a copy, the name an image of a card is saved under, the due
// list and a place in Unsorted. A card is called by its title or its name first, then its own words, so a memo or a video
// is called by its title, not its transcript, and a picture is called by its label. One example of each kind of card, and
// the ones that hold less, in the format the app writes now.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DUE = '2099-01-01';
// the card, then what each place calls it: Layers, the Myra chip, the copy's text, the image's name, the due list, Unsorted
type Row = [id: string, type: string, more: Record<string, unknown>, ...called: (string | null)[]];
const ROWS: Row[] = [
  [
    'n1',
    'note',
    { title: 'ZqNoteTitle', body: 'ZqNoteBody', due: DUE },
    'ZqNoteTitle',
    'Note · “ZqNoteTitle”',
    'ZqNoteBody',
    'ZqNoteTitle',
    'ZqNoteTitle',
    'ZqNoteBody',
  ],
  [
    'n2',
    'note',
    { body: 'ZqBodyOnly\nsecond line', due: DUE },
    'ZqBodyOnly second line',
    'Note · “ZqBodyOnly second line”',
    'ZqBodyOnly\nsecond line',
    'ZqBodyOnly\nsecond line',
    'ZqBodyOnly second line',
    'ZqBodyOnly\nsecond line',
  ],
  [
    'n3',
    'note',
    { title: 'ZqTitleOnly', due: DUE },
    'ZqTitleOnly',
    'Note · “ZqTitleOnly”',
    'ZqTitleOnly',
    'ZqTitleOnly',
    'ZqTitleOnly',
    'ZqTitleOnly',
  ],
  [
    'n4',
    'note',
    { body: '**ZqBold** and [ZqLink](https://example.com)', rich: true, due: DUE },
    'ZqBold and ZqLink (https://example.com)',
    'Note · “ZqBold and ZqLink (https://example”',
    'ZqBold and ZqLink (https://example.com)',
    'ZqBold and ZqLink (https://example.com)',
    'ZqBold and ZqLink (https://example.com)',
    '**ZqBold** and [ZqLink](https://example.com)',
  ],
  ['n5', 'note', { due: DUE }, 'Note', 'Note', '1 Fenmyr card', 'Card', 'Note', ''],
  [
    'c1',
    'checklist',
    { title: 'ZqList', items: [{ t: 'ZqItem1', done: false }], due: DUE },
    'ZqList',
    'Checklist · “ZqList”',
    'ZqList',
    'ZqList',
    'ZqList',
    'ZqList',
  ],
  [
    'c2',
    'checklist',
    { items: [{ t: 'ZqItemOnly', done: false }], due: DUE },
    'ZqItemOnly',
    'Checklist',
    '1 Fenmyr card',
    'Card',
    'Checklist',
    '',
  ],
  ['bt', 'bigTitle', { text: 'ZqBig' }, 'ZqBig', 'Big title · “ZqBig”', 'ZqBig', 'ZqBig', null, 'ZqBig'],
  [
    'i1',
    'image',
    { src: PX, label: 'ZqCaption' },
    'ZqCaption',
    'Image · “ZqCaption”',
    'ZqCaption',
    'ZqCaption',
    null,
    '',
  ],
  ['i2', 'image', { src: PX }, 'Image', 'Image', '1 Fenmyr card', 'Image', null, ''],
  [
    'l1',
    'link',
    { title: 'ZqLinkTitle', url: 'https://example.com/a', description: 'ZqDesc' },
    'ZqLinkTitle',
    'Link · “ZqLinkTitle”',
    'ZqLinkTitle',
    'ZqLinkTitle',
    null,
    'ZqLinkTitle',
  ],
  [
    'l2',
    'link',
    { url: 'https://example.com/b' },
    'example.com',
    'Link',
    '1 Fenmyr card',
    'Card',
    null,
    'https://example.com/b',
  ],
  [
    'k1',
    'colour',
    { name: 'ZqColour', hex: '#c0ffee' },
    'ZqColour',
    'Colour · “ZqColour”',
    'ZqColour',
    'ZqColour',
    null,
    'ZqColour',
  ],
  ['k2', 'colour', { hex: '#c0ffef' }, '#C0FFEF', 'Colour', '1 Fenmyr card', 'Card', null, ''],
  [
    'o1',
    'collection',
    { name: 'ZqColl', kids: [] },
    'ZqColl',
    'Collection · “ZqColl”',
    'ZqColl',
    'ZqColl',
    null,
    'ZqColl',
  ],
  ['o2', 'collection', { kids: [], kanban: true }, 'Kanban', 'Collection', '1 Fenmyr card', 'Card', null, ''],
  [
    'd1',
    'doc',
    { title: 'ZqDocTitle', body: 'ZqDocBody' },
    'ZqDocTitle',
    'Doc · “ZqDocTitle”',
    'ZqDocTitle',
    'ZqDocTitle',
    null,
    'ZqDocTitle',
  ],
  ['d2', 'doc', { body: 'ZqDocBodyOnly' }, 'Doc', 'Doc', '1 Fenmyr card', 'Card', null, ''],
  ['v1', 'canvas', { title: 'ZqCanvas' }, 'ZqCanvas', 'Canvas · “ZqCanvas”', 'ZqCanvas', 'ZqCanvas', null, 'ZqCanvas'],
  [
    's1',
    'shape',
    { shape: 'circle', text: 'ZqShape' },
    'Circle',
    'Shape · “ZqShape”',
    'ZqShape',
    'ZqShape',
    null,
    'ZqShape',
  ],
  ['s2', 'shape', { shape: 'rect' }, 'Rectangle', 'Shape', '1 Fenmyr card', 'Shape', null, ''],
  [
    'm1',
    'voiceMemo',
    { title: 'ZqMemoTitle', transcript: 'ZqMemoWords', ready: true },
    'Voice memo',
    'Voice memo · “ZqMemoTitle”',
    'ZqMemoWords',
    'ZqMemoTitle',
    null,
    'ZqMemoWords',
  ],
  [
    'm2',
    'voiceMemo',
    { transcript: 'ZqMemoWordsOnly', ready: true },
    'Voice memo',
    'Voice memo · “ZqMemoWordsOnly”',
    'ZqMemoWordsOnly',
    'ZqMemoWordsOnly',
    null,
    'ZqMemoWordsOnly',
  ],
  [
    'm3',
    'voiceMemo',
    { title: 'ZqMemoTitleOnly', ready: true },
    'Voice memo',
    'Voice memo · “ZqMemoTitleOnly”',
    'ZqMemoTitleOnly',
    'ZqMemoTitleOnly',
    null,
    'ZqMemoTitleOnly',
  ],
  [
    'u1',
    'video',
    { title: 'ZqVideoTitle', transcript: 'ZqVideoWords', ready: true },
    'ZqVideoTitle',
    'Video · “ZqVideoTitle”',
    'ZqVideoWords',
    'ZqVideoTitle',
    null,
    'ZqVideoWords',
  ],
  [
    'p1',
    'spotify',
    { title: 'ZqSpot', url: 'https://open.spotify.com/track/abc', kind: 'track', sid: 'abc' },
    'ZqSpot',
    'Spotify · “ZqSpot”',
    'ZqSpot',
    'ZqSpot',
    null,
    'ZqSpot',
  ],
  [
    'f1',
    'screen',
    { name: 'ZqScreen', device: 'Custom' },
    'ZqScreen',
    'Screen · “ZqScreen”',
    'ZqScreen',
    'ZqScreen',
    null,
    'ZqScreen',
  ],
  [
    'e1',
    'section',
    { name: 'ZqSection' },
    'ZqSection',
    'Section · “ZqSection”',
    'ZqSection',
    'ZqSection',
    null,
    'ZqSection',
  ],
  ['b1', 'box', { img: 'ZqBoxDesc' }, 'Image spot', 'Box', '1 Fenmyr card', 'Card', null, ''],
  ['x1', 'text', { text: 'ZqText' }, 'ZqText', 'Text · “ZqText”', 'ZqText', 'ZqText', null, 'ZqText'],
  ['a1', 'icon', { icon: 'star' }, 'star', 'Icon · “star”', 'star', 'star', null, 'star'],
  ['o3', 'font', { font: 'Figtree' }, 'Figtree', 'Font', '1 Fenmyr card', 'Card', null, ''],
  [
    'o4',
    'font',
    { font: 'Figtree', sample: 'ZqSample' },
    'Figtree',
    'Font · “ZqSample”',
    'ZqSample',
    'ZqSample',
    null,
    'ZqSample',
  ],
  [
    'h1',
    'vaultNote',
    { title: 'ZqVault', vault: 'zq', path: 'a.md', missing: true },
    'ZqVault',
    'Vault note · “ZqVault”',
    'ZqVault',
    'ZqVault',
    null,
    'ZqVault',
  ],
];
const SURFACES = [
  'Layers',
  'the chip Myra’s chat shows',
  'the text of a copy',
  'the name of an image',
  'the due list',
  'Unsorted',
];
const at = (k: number) => ({ x: (k % 8) * 260, y: Math.floor(k / 8) * 260, w: 200, h: 130, r: 0, color: 'white' });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Zq',
  cards: ROWS.map(([id, type, more], k) => card(id, type, { ...at(k), ...more })),
  tray: ROWS.map(([id, type, more], k) => card(`t_${id}`, type, { ...at(k), ...more })),
  view: { x: 60, y: 40, z: 0.42 },
});
// Spotify's player is a page from Spotify, and what it logs (a React error at times) would count as this page's. So the
// app opens on another board, Spotify is answered with an empty page, and only then is the board with the player opened.
const l = await launch({
  boards: [
    onPage,
    board('b0', { v: BOARD_FORMAT, name: 'Zq first', cards: [card('n0', 'note', { ...at(0), title: 'Zqfirst' })] }),
  ],
  open: 'b0',
  claude: true,
});
const { page } = l;
await l.app.context().route(/open\.spotify\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
await page.evaluate(() => window.__fenmyr.openBoard('b1'));
await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'b1' && document.querySelector('#cards .card'));
await still(page);
const ids = ROWS.map(([id]) => id);
const lists: Record<string, Map<string, string | null>> = Object.fromEntries(SURFACES.map(s => [s, new Map()]));
const put = (surface: string | undefined, id: string, words: string | null) => lists[surface ?? '']?.set(id, words);
try {
  await still(page);
  // Layers holds only the rows in view in the page, so the list is read a half view at a time down to its end
  const layers = await page.evaluate(async () => {
    const list = document.getElementById('layers');
    const seen = new Map<string | null, string | null | undefined>();
    if (!list) return [];
    const frames = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    for (let top = 0; ; top += Math.max(1, list.clientHeight / 2)) {
      list.scrollTop = top;
      await frames();
      for (const e of list.querySelectorAll('.ly[data-key]'))
        seen.set(e.getAttribute('data-key'), e.querySelector('.ly-n')?.textContent);
      if (top >= list.scrollHeight - list.clientHeight) break;
    }
    list.scrollTop = 0;
    return [...seen];
  });
  const [due, tray] = await page.evaluate(() => [
    Object.values<{ c: string; n: string }>(JSON.parse(localStorage.getItem('fenmyr:due') ?? '{}')).map(d => [
      d.c,
      d.n,
    ]),
    [...document.querySelectorAll('#trayList .tray-item')].map(e => [
      e.getAttribute('data-id')?.replace(/^t_/, ''),
      e.textContent,
    ]),
  ]);
  for (const [id, words] of layers ?? []) put('Layers', id ?? '', words ?? '');
  for (const [id, words] of due ?? []) put('the due list', id ?? '', words ?? '');
  for (const [id, words] of tray ?? []) put('Unsorted', id ?? '', words ?? '');

  // what a copy puts on the clipboard as text
  for (const id of ids)
    put(
      'the text of a copy',
      id,
      await page.evaluate(id => {
        window.__fenmyr.selectOnly([id]);
        return window.__fenmyr.copyCards()?.text ?? null;
      }, id),
    );

  // the chip for the one card Myra sees
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  for (const id of ids) {
    await page.evaluate(id => {
      window.__fenmyr.selectOnly([id]);
      window.__fenmyr.applyToolbar();
    }, id);
    await still(page);
    put(
      'the chip Myra’s chat shows',
      id,
      (await page.locator('#mcSees [data-chip="sel"] .mcs-t').first().textContent()) ?? null,
    );
  }
  await page.click('#mcClose');
  await page.waitForFunction(() => !document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));

  // the name an image of a card is saved under, each from its own right-click on a board put back as it was laid out
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 330, y: 170, z: 0.42 });
    window.__fenmyr.applyView();
    Reflect.set(window, 'exported', []);
    window.Fenmyr.exportRect = async o => {
      const seen = Reflect.get(window, 'exported');
      if (Array.isArray(seen)) seen.push(o.name);
      return o.name;
    };
  });
  for (const [k, id] of ids.entries()) {
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    const box = await rect(page, `#cards [data-id="${id}"]`);
    await page.mouse.click(box.x + 6, box.y + 6, { button: 'right' });
    await page.getByText('Export as image', { exact: true }).click();
    await page.waitForFunction(k => Reflect.get(window, 'exported').length > k, k);
    put('the name of an image', id, (await page.evaluate(() => Reflect.get(window, 'exported'))).at(-1) ?? null);
    await still(page);
  }

  for (const [s, surface] of SURFACES.entries())
    assert.deepStrictEqual(
      ROWS.map(([id]) => [id, lists[surface]?.get(id) ?? null]),
      ROWS.map(([id, , , ...called]) => [id, called[s]]),
      `${surface} calls each card by the first part of its kind that calls it, and says what a card is when it has none`,
    );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('PARTS CALLED OK');
} finally {
  await l.close();
}
