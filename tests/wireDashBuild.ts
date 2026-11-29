// What a build tells the builder of a dashed wire: its entry in a card's brief says "optional": true, and a solid wire,
// or one saved with dash false, says nothing of the kind. The prompt says what that means, a secondary route the person
// can skip, and never mentions how the line is drawn.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-wire-dash-build-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
fs.mkdirSync(path.join(repo, 'prototypes'));

const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;

const landed = (reply: string) =>
  page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
    reply,
  );

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' });
    const note = (id: string, y: number) => ({
      id,
      type: 'note' as const,
      x: 0,
      y,
      w: 220,
      h: 140,
      body: id,
    });
    await window.Fenmyr.save({
      id: 'pb',
      name: 'Checkout',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [note('cart', 0), note('pay', 300), note('gift', 600), note('done', 900)],
      wires: [
        { id: 'w1', a: 'cart', b: 'pay', arrow: true },
        { id: 'w2', a: 'cart', b: 'gift', arrow: true, dash: true, label: '  maybe  ', bend: 30, w: 4 },
        { id: 'w3', a: 'gift', b: 'done', dash: true },
        { id: 'w4', a: 'pay', b: 'done', dash: false },
        { id: 'w5', a: 'pay', b: 'gift' },
      ],
      tray: [],
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('pb');
  }, repo);
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="done"]'));
  await still(page);

  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'First.' });
  await page.evaluate(() =>
    window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'Build it.' } }, 'Build it.'),
  );
  await landed('First.');
  const [first] = standIn.builds();
  assert(first, 'the builder was run');
  const found = /\nTHE CARDS ON THE BOARD \(([^\n]*)\):\n([\s\S]*?)\n\nPICTURES OF THEM/.exec(first);
  assert(found, 'the prompt has its cards');
  const [, words = '', list = ''] = found;
  const sent: unknown = JSON.parse(list);
  assert(Array.isArray(sent), 'the cards are a list');
  const wires = new Map(sent.flatMap(c => (isRecord(c) ? [[String(c.id), c.wires] as const] : [])));

  assert.deepStrictEqual(
    wires.get('cart'),
    [
      { to: 'pay', arrow: 'end' },
      { to: 'gift', arrow: 'end', label: 'maybe', optional: true },
    ],
    'a dashed wire is marked optional beside its arrow and words, and a solid one is not',
  );
  assert.deepStrictEqual(wires.get('gift'), [{ to: 'done', arrow: 'none', optional: true }], 'whatever its arrow');
  assert.deepStrictEqual(
    wires.get('pay'),
    [
      { to: 'done', arrow: 'none' },
      { to: 'gift', arrow: 'none' },
    ],
    'a wire saved with dash false, and a plain one, say nothing of being optional',
  );
  assert.match(
    words,
    /"optional": true marks a dashed wire, a secondary route the person can skip, so build it as one and never as the main path/,
    'the prompt says what optional means: a route the person can skip, built as a secondary one',
  );
  assert(!/dash/i.test(list), 'and the builder is never sent how a line is drawn');
} finally {
  await l.close();
}
console.log('WIRE DASH BUILD OK');
