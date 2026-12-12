// A process's spec card is a printout, so a build is not sent it. On a process board with a note per step, a Messages doc and
// the spec card Put spec on board made (its id is the prototype's `spec`), with a stand-in builder: the cards the build is
// sent, and src/board.json written from them, hold the steps and the Messages doc and not the spec card, whether nothing is
// selected or the spec card is, and the chip's count of what a build would take counts the same three cards. Myra's question
// is sent the spec card's id, which her prompt calls a snapshot and not part of the process, and none once it is deleted.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Card } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-spec-build-');
const data = path.join(work, 'data');
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(
  path.join(data, 'fenmyr', 'folders.json'),
  JSON.stringify({
    projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
    folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
    order: {},
  }),
);
const l = await launch({ claude: true, data });
const standIn = buildStandIn(l);
const { page } = l;
const c = checks();

const note = (id: string, x: number, title: string): Card => ({ id, type: 'note', x, y: 0, w: 220, h: 140, title });
const doc = (id: string, x: number, title: string, body: string): Card => ({
  id,
  type: 'doc',
  x,
  y: 300,
  w: 240,
  h: 120,
  title,
  body,
});
const SPEC = 'spec1';
const cards: Card[] = [
  note('submit', 0, 'Submit expense'),
  note('pay', 300, 'Pay'),
  doc('messages', 0, 'Messages', 'Your expense is paid.'),
  doc(
    SPEC,
    300,
    'Expense approval spec',
    '# Expense approval\n\n> A snapshot of the process as the preview showed it.',
  ),
];
const FLOW = fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8');

// the ids of the cards a build's prompt lists, in the order it lists them
function sentIds(prompt: string) {
  const found = /\nTHE CARDS ON THE BOARD \([^\n]*\):\n([\s\S]*?)\n\nPICTURES OF THEM/.exec(prompt);
  assert(found, 'the prompt has its cards');
  const list: unknown = JSON.parse(found[1] ?? '');
  assert(Array.isArray(list), 'the cards are a list');
  return list.map(x => String(x.id)).toSorted();
}
const build = async (request: string, selected: string[]) => {
  const before = standIn.builds().length;
  standIn.next({ files: { 'src/flow.json': FLOW }, reply: `Built: ${request}` });
  await page.evaluate(
    ({ ids, request }) => {
      window.__fenmyr.selectOnly(ids);
      return window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request } }, request);
    },
    { ids: selected, request },
  );
  await eventually(() => standIn.builds().length, before + 1, { label: 'the build is sent to the builder' });
  await page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
    `Built: ${request}`,
  );
  await quiet(page, { motion: false });
  return standIn.builds()[before] ?? '';
};

try {
  const dir = await page.evaluate(
    async ({ repo, cards, spec }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Expense', stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Expense',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop', spec },
        cards,
        wires: [{ id: 'w1', a: 'submit', b: 'pay', arrow: true }],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      return proto.dir;
    },
    { repo, cards, spec: SPEC },
  );
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await quiet(page, { motion: false });
  const boardFile = () => JSON.parse(fs.readFileSync(path.join(repo, dir, 'src/board.json'), 'utf8'));

  await c.check('the board keeps the spec card, which the prototype remembers', async () => {
    const found = await page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      return { spec: b.kind === 'prototype' ? b.proto.spec : null, ids: b.cards.map(x => x.id).toSorted() };
    });
    assert.strictEqual(found.spec, SPEC);
    assert.deepStrictEqual(found.ids, ['messages', 'pay', SPEC, 'submit']);
  });

  await c.check('a build from the whole board is sent the steps and the Messages doc, not the spec card', async () => {
    const prompt = await build('Build the expense flow.', []);
    assert.deepStrictEqual(sentIds(prompt), ['messages', 'pay', 'submit']);
    assert.ok(!prompt.includes(SPEC) && !prompt.includes('Expense approval spec'), 'and nothing of it');
    assert.deepStrictEqual(
      boardFile()
        .cards.map((x: { id: string }) => x.id)
        .toSorted(),
      ['messages', 'pay', 'submit'],
      'src/board.json is the board as it was sent, so it has none either',
    );
  });

  await c.check('with the spec card selected, it is still not sent, and the build is of the other cards', async () => {
    const prompt = await build('Check the spec card.', [SPEC]);
    assert.deepStrictEqual(sentIds(prompt), ['messages', 'pay', 'submit']);
    assert.ok(!prompt.includes('Expense approval spec'));
  });

  await c.check('with the spec card and a step selected, the build is of the step only', async () => {
    const prompt = await build('Change the first step.', [SPEC, 'submit']);
    assert.deepStrictEqual(sentIds(prompt), ['submit']);
  });

  await c.check('the chip counts the cards a build is sent, and so not the spec card', async () => {
    const parts = await page.evaluate(() => window.__fenmyr.buildUse([], 200_000).parts);
    assert.strictEqual(parts.find(p => p.kind === 'cards')?.count, 3);
  });

  const asked = async () => {
    const before = standIn.asks().length;
    standIn.answer({ say: 'ok' });
    await page.evaluate(() => window.__fenmyr.ask('Is the spec right?'));
    await eventually(() => standIn.asks().length, before + 1, { label: 'Myra is asked' });
    return standIn.asks()[before] ?? '';
  };
  const TOLD = `The doc card with id "${SPEC}" is the spec Fenmyr wrote from an earlier build: a snapshot, not part of the process.`;

  await c.check('Myra is told which card is the spec, as a snapshot and not part of the process', async () => {
    const prompt = await asked();
    assert.ok(prompt.includes(TOLD), 'her prompt names it');
    assert.ok(prompt.includes('"spec":"spec1"') || prompt.includes('"spec": "spec1"'), 'as her board does');
  });

  await c.check('with the card deleted, she is told nothing of one', async () => {
    await page.evaluate(id => {
      const b = window.__fenmyr.curBoard();
      b.cards = b.cards.filter(x => x.id !== id);
      window.__fenmyr.renderAll();
    }, SPEC);
    const prompt = await asked();
    assert.ok(!prompt.includes('is the spec Fenmyr wrote'), 'her prompt says nothing of it');
    assert.ok(!prompt.includes(SPEC), 'and her board has no id for it');
  });

  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS SPEC BUILD OK');
