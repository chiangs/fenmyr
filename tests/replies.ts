// What Myra's replies do to a board, her chat, the library and the templates, pinned against a golden file so a
// change in how a reply is applied cannot go unnoticed. `node tests/replies.ts --write` records it from this build.
//
// The golden file was first recorded from apply.ts as it was before #241. Changed on purpose since:
// - "I touched N cards" counts each card once. A card she moved and edited counted twice, and fewer cards can mean
//   no guessed next steps.
// - Cards a template adds to the board, and her vault note cards, are among the cards she touched: a template she
//   saves "from new" keeps them, she glides to them, counts them and guesses next steps from them.
// - Timers, animations and the library run after the board changes, not before.
// - Pictures load three at a time, not one after another, and still land in the reply's order.
// - 4a: a reply that changes the board shows Changed on the board with its lines, then Show on board and Undo; the
//   buttons under a line follow a fixed order of rows, not the order they are kept in. A new collection's line counts
//   the cards filed into it, which are then no move of their own, and a card taken out of a collection is a move.
// - 4b: the notes she read move from her words to a line of links under them, naming the notes she used, or every
//   note she was given when she named none. Her own next steps show beside her other buttons; guessed ones still give
//   way to them.
// - The tools panel: the bottom bar is centred, so her joined chat opens from the middle of the window and the board
//   beside it is narrower; the cards a library or new-board reply lays out land in other places.
// - The library: her projects.create opens the New project dialog instead of making a project, so the scenario makes
//   Garden itself first; her folders.create makes a folder as /folder does and she says so after her words.
// - Zoom leaves the bottom bar: her box is the whole bar, so her joined chat opens 32 px further left and the board
//   beside it is wider; those cards land in other places again.
// - Board format (#550): a template she saves says its format, `v`. A checklist's heading and a doc's title are `title`,
//   and she writes them as `title`, so those cards say it where they said `text`.
// - Board format (#550): a colour, a collection and a screen are named `name`, a section's words are its `name` too, and
//   an icon holds its glyph as `icon`. She writes a colour's name as `name`, so those cards say it where they said
//   `label`, a collection's header says it where it said `text`, a colour she adds has no empty text, and the recorded
//   boards say v 4.
// - Board format (#550): the pill on top of a card is `label`, and she writes it as `label`, so a picture's caption says it
//   where it said `tagText`, and the recorded boards say v 5.
// - Board format (#550): a note's words are its `body`, and she writes them as `body`, so a note says it where it said
//   `text`, and the recorded boards say v 6.
// - Board format (#550): a checklist, a collection, a screen and a big title have the ids `checklist`, `collection`, `screen`
//   and `bigTitle`, and she adds a checklist and a big title by them, so those cards say them where they said todo, coll,
//   frame and title, and the recorded boards say v 9.
// - Board format (#550): a colour, a voice memo, a drawing, a vault note and a pen shape have the ids `colour`, `voiceMemo`,
//   `drawing`, `vaultNote` and `penShape`, and she adds a colour by it, so those cards say them where they said swatch,
//   audio, ink, vnote and path, and the recorded boards say v 10.
// - Board format 12 (#518): each card has its order key `ord`, a collection its cards' keys in `kidOrd`, a kanban its
//   columns' ids and keys in `colIds` and `colOrd`, and a checklist item its `id` and `ord`, so the recorded boards hold
//   them, the numbers their random ids take move the numbers after them, and the templates she saves say v 12.
// - Board format 13: a card made with corners keeps them in `startRadius`, so the screens and boxes she adds hold it, and the
//   templates she saves say v 13.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import type { Page } from 'playwright';
import { replyBoard } from './fixtures/boards.ts';
import { launch, settle } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const GOLDEN = path.join(import.meta.dirname, 'fixtures/replies.json');
const writing = process.argv.includes('--write');
const SCENARIOS = ['everything', 'vault', 'library', 'buttons', 'counted', 'newBoard'] as const;
const boards = SCENARIOS.map(id => replyBoard(id, id));

// ids the fixture gave; every other id was made by the reply, and is named @1, @2… in the order it first appears
const known = new Set<string>(SCENARIOS);
for (const b of boards) {
  const lists = [b.cards, b.tray, b.links, b.trayLinks].flatMap(l => (Array.isArray(l) ? l : []));
  for (const x of lists) if (typeof x === 'object' && x !== null && 'id' in x) known.add(String(x.id));
}
// tilt is random, a template's `made` is a time, and the view follows the glide to what she made
const DROP = new Set(['r', 'made', 'view']);

function normalize(x: unknown) {
  const names = new Map<string, string>();
  const collect = (v: unknown, keys: Set<string>, key = '') => {
    if (Array.isArray(v)) for (const item of v) collect(item, keys, key);
    else if (typeof v === 'object' && v !== null) for (const [k, val] of Object.entries(v)) collect(val, keys, k);
    else if (typeof v === 'string' && keys.has(key) && !known.has(v) && !names.has(v))
      names.set(v, `@${names.size + 1}`);
  };
  collect(x, new Set(['id']));
  collect(x, new Set(['group', 'tie', 'colIds']));
  // a picture she added goes to a file named by its content
  const rename = (s: string) => names.get(s) ?? (/^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.png$/.test(s) ? 'a file' : s);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v === 'object' && v !== null)
      return Object.fromEntries(
        Object.entries(v)
          .filter(([k, val]) => !DROP.has(k) && val !== undefined)
          .map(([k, val]) => [rename(k), walk(val)]),
      );
    return typeof v === 'string' ? rename(v) : v;
  };
  return walk(x);
}

async function shot(page: Page) {
  return page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    const chat = [...document.querySelectorAll('#mcList .mc-msg:not(.typing)')].map(d => ({
      who: d.classList.contains('me') ? 'me' : 'myra',
      text: d.firstChild?.textContent ?? '',
      summary: [...d.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      sources: [...d.querySelectorAll('.m-sources')].map(s => [...s.children].map(c => c.textContent ?? '')),
      acts: [...d.querySelectorAll('.m-acts button')].map(a => a.textContent ?? ''),
    }));
    return {
      board: {
        name: b.name,
        cards: b.cards,
        wires: b.wires,
        tray: b.tray,
        trayWires: b.trayWires ?? [],
        tags: b.tags ?? [],
      },
      chat,
      timer: window.__fenmyr.timerState()?.purpose ?? null,
    };
  });
}

async function open(page: Page, id: string) {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await quiet(page, { motion: false });
}

const l = await launch({ boards, open: 'everything', settings: { emoji: false } });
const { page } = l;
await page.evaluate(() => {
  document.getElementById('mPill')?.click();
  const picture = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.toDataURL('image/png');
  };
  window.Fenmyr.fetchImage = async (url: string) => {
    if (url === 'bad') throw new Error('no picture there');
    return url === 'tall' ? picture(30, 60) : picture(40, 30);
  };
});
await settle(page);
const result: Record<string, unknown> = {};

// 1. every change a reply can make to the board, in one reply
await page.evaluate(() =>
  window.__fenmyr.applyMyra(
    {
      say: 'Here you go.',
      collections: [
        { name: 'Sprint', kanban: true, columns: ['Now', 'Next'] },
        { name: 'Loose ends', color: 'butter' },
      ],
      add: [
        { type: 'checklist', title: 'Trip', items: ['tickets', { t: 'bags', done: true }] },
        { type: 'bigTitle', text: 'A heading' },
        { type: 'colour', hex: '#336699', name: 'Sea' },
        { type: 'doc', title: 'Notes doc', body: '# Notes\n\nHello' },
        { type: 'font', font: 'Lora', sample: 'The quick fox' },
        {
          body: 'Filed note',
          in: 'Sprint',
          column: 'Next',
          tags: ['idea', 'new one'],
          due: '2099-12-01',
          color: 'mint',
        },
        { body: 'Into the backlog', in: 'kb', column: 'Done' },
        { body: 'Placed note', x: 1300, y: 100 },
      ],
      titles: [{ text: 'Big title' }],
      place: [{ id: 'u1' }],
      move: [{ id: 'n1', x: 40, y: 1100, color: 'pink' }],
      edit: [
        { id: 't1', title: 'Errands today', items: ['milk', 'eggs'] },
        { id: 'n2', body: 'Second note, longer', tags: ['idea'], due: '2099-12-02', size: 'l' },
        { id: 'k1', body: 'Write the brief and send it round to the whole team before Friday, so they can read it' },
        { id: 'n4', in: 'Loose ends' },
        { id: 'i1', in: '' },
        { id: 'u3', body: 'Loose idea, edited' },
        { id: 'd1', body: '# Plan\n\nSecond draft' },
        { id: 's1', hex: '#AA5500', name: 'Rust' },
        { id: 'gone', body: 'Not here' },
      ],
      remove: ['n3', 'u4'],
      connect: [['n1', 'n2'], { a: 'n2', b: 'n3' }],
      screens: [
        {
          name: 'Home',
          items: [
            { piece: 'Nav bar', title: 'Home' },
            { piece: 'Text', text: 'Hello' },
            { piece: 'Image', img: 'A garden' },
          ],
        },
      ],
      images: [{ url: 'wide', caption: 'First' }, { url: 'bad' }, { url: 'tall', x: 2200, y: 0 }],
    },
    'do everything',
  ),
);
await quiet(page);
result.everything = await shot(page);

// 2. vault notes: only the ones she was given, once each, and the line about what she read
await open(page, 'vault');
await page.evaluate(async () => {
  const note = (rel: string, title: string) => ({
    vault: 'Notes',
    vaultId: 'v1',
    rel,
    title,
    tags: ['vault'],
    props: undefined,
    excerpt: `${title} excerpt`,
    text: `${title} text`,
  });
  const used = [note('a.md', 'Alpha'), note('b.md', 'Beta')];
  await window.__fenmyr.applyMyra(
    {
      say: 'From your vault.',
      vaultNotes: [
        { vault: 'Notes', path: 'a.md' },
        { vault: 'Notes', path: 'a.md' },
        { vault: 'Notes', path: 'zzz.md' },
        { vault: 'Notes', path: 'b.md' },
      ],
    },
    'what do my notes say',
    { asked: true, used },
  );
  await new Promise(r => setTimeout(r, 700));
  await window.__fenmyr.applyMyra({ say: 'Nothing there.' }, 'anything else', { asked: true, used: [] });
});
await quiet(page, { motion: false });
result.vault = await shot(page);

// 3. the library and templates: folders and projects, moving this board, using, saving and editing templates
await open(page, 'library');
await page.evaluate(async () => {
  await window.__fenmyr.saveAsTemplate('Starter', ['n1', 'n2'], { mode: 'add' });
  await window.__fenmyr.saveAsTemplate('Old name', ['s1'], { mode: 'add' });
  await window.__fenmyr.createProject('Garden');
  await window.__fenmyr.applyMyra(
    {
      say: 'Sorted.',
      folders: {
        create: [{ name: 'Plans', project: 'Garden' }, 'Loose'],
        rename: [{ from: 'Loose', to: 'Odds' }],
        move: [{ board: 'library', folder: 'Plans', project: 'Garden' }],
      },
      useTemplate: { name: 'Starter', mode: 'add' },
      add: [{ body: 'For the template' }],
      saveTemplate: { name: 'From new', fromNew: true, description: 'Made by Myra' },
      editTemplate: { name: 'Old name', newName: 'New name', description: 'Renamed', mode: 'new' },
    },
    'tidy my library',
  );
});
// the folders, the project and the templates are made one host call after another, each answered after the last
await quiet(page, { motion: false });
result.library = {
  ...(await shot(page)),
  // boards are listed in the order they were last saved, which the pin doesn't care about
  library: await page.evaluate(() => {
    const lib = window.__fenmyr.lib();
    return { ...lib, boards: lib.boards.sort((a, b) => a.id.localeCompare(b.id)) };
  }),
  templates: await page.evaluate(async () =>
    (await window.Fenmyr.templates()).sort((a, b) => a.name.localeCompare(b.name)),
  ),
};

// 4. her buttons: confirm, the vault offer with no vault, next steps given and guessed, emoji off, timer, animation
await open(page, 'buttons');
for (const r of [
  { say: 'Shall I make it?', confirm: 'Yes, build it' },
  { say: 'Shall I, and then?', confirm: 'Yes', next: ['After that'] },
  { say: 'Maybe the vault?', offerVault: true },
  { say: 'What next? 🎉', next: ['Do this 🎉', 'Then that', 'And more', 'Too many'] },
  { say: 'A swatch for you.', add: [{ type: 'colour', hex: '#123456' }] },
  { say: 'Tea time 👋', timer: { minutes: 5, purpose: 'Tea' }, animate: 'happy' },
])
  await page.evaluate(async r => {
    await window.__fenmyr.applyMyra(r, 'a question');
    await new Promise(res => setTimeout(res, 700));
  }, r);
result.buttons = { ...(await shot(page)), anim: await page.evaluate(() => window.__fenmyr.lastAnimName()) };

// 5. no words from her: she counts what she touched, or just says she's done. A card she moves or edits counts even
// when that changes nothing: a card in a kanban goes back to its column, and an edit can repeat what it says.
await open(page, 'counted');
for (const r of [
  { add: [{ body: 'One' }], move: [{ id: 'n1', x: 50, y: 1100 }], edit: [{ id: 'n1', body: 'Moved and edited' }] },
  { remove: ['n2'] },
  { move: [{ id: 'k1', x: 2000, y: 2000 }] },
  { edit: [{ id: 'n3', body: 'Third note' }] },
])
  await page.evaluate(async r => {
    await window.__fenmyr.applyMyra(r, 'go');
    await new Promise(res => setTimeout(res, 700));
  }, r);
result.counted = await shot(page);

// 6. a template that opens a new board: the rest of the reply lands there
await open(page, 'newBoard');
await page.evaluate(async () => {
  await window.__fenmyr.saveAsTemplate('Fresh', ['t1'], { mode: 'new' });
  await window.__fenmyr.applyMyra(
    { say: 'A new board.', useTemplate: { name: 'Fresh', mode: 'new' }, add: [{ body: 'On the new board' }] },
    'start fresh',
  );
});
// the timer chip from the buttons' scenario is still counting down, and the golden file reads no box
await quiet(page, { motion: false });
result.newBoard = await shot(page);

const errors = [...l.errors];
await l.close();
assert.deepStrictEqual(errors, [], 'no page errors');
const now = Object.fromEntries(Object.entries(result).map(([k, v]) => [k, normalize(v)]));
if (writing) {
  fs.writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`);
  console.log(`wrote ${GOLDEN}`);
} else {
  const golden: unknown = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  assert(typeof golden === 'object' && golden !== null);
  const differ = Object.entries(now).filter(([k, v]) => !util.isDeepStrictEqual(v, Reflect.get(golden, k)));
  for (const [k, v] of differ) {
    try {
      assert.deepStrictEqual(v, Reflect.get(golden, k), k);
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
    }
  }
  assert.deepStrictEqual(
    differ.map(([k]) => k),
    [],
    'replies that differ from the golden file',
  );
}
console.log('REPLIES OK');
