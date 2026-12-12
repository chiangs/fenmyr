// Put these on the board, in a process prototype's Try panel: the changes that work are kept by asking Myra to change the cards
// they came from, then to build, and the build is checked against what was tried. On the expense flow, with its parts made
// from the board's cards, a stand-in Myra and a stand-in builder: two changes tried (the moves over and up to £1,000 both
// compare with £5,000, the second going against a rule the person says to change too) put one line in her chat, "Put these
// on the board: ...", and she is told the cards, the wires and the rule they came from. Her answer relabels the two wires and
// rewrites the Rules note as one change set, one Undo takes both back, and the build she asks for is sent both changes. A
// builder that makes one of them gives a record with the other missed, which the block says and Myra's line repeats, and Try
// again asks her for only that one, whose build then makes it and says nothing. A frame that sends 21 changes, or sends any
// while a capture is shown, asks nothing, and the first says why in the preview's log.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import type { Card, Wire } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { expenseCards } from './support/expenseCards.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-put-on-board-');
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
const frame = page.frameLocator('#pr-preview iframe');
const c = checks();

const panel = frame.locator('aside[aria-label="Try a change"]');
const conflict = frame.locator('section[aria-label="A change goes against a rule"]');
const click = (where: Locator) => where.dispatchEvent('click');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const BIG = 'Manager approves → Finance checks, after Approve, when Amount is over £1,000';
const SMALL = 'Manager approves → Pay, after Approve, when Amount is £1,001 or less';
const changeNumber = async (move: string, amount: string) => {
  await click(panel.getByRole('button', { name: 'Change a number' }));
  const form = frame.getByRole('form', { name: 'Change a number' });
  await form.getByLabel('What to change').selectOption({ label: move });
  await form.getByLabel('Amount').fill(amount);
  await click(form.getByRole('button', { name: 'Try this' }));
  await form.waitFor({ state: 'detached' });
};

const MISSED = 'I didn’t make 1 of the changes you tried: ';
const RULES = 'Over £1,000 is paid only after finance approves.';
const note = (id: string, x: number, y: number, title: string, body?: string): Card => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 140,
  title,
  ...(body ? { body } : {}),
});
const cards: Card[] = [
  note('submit', 0, 0, 'Submit expense'),
  note('approve', 300, 0, 'Manager approves'),
  note('finance', 600, -200, 'Finance checks'),
  note('pay', 600, 200, 'Pay'),
  note('rules', 0, 400, 'Rules', RULES),
];
const wire = (id: string, b: string, label: string): Wire => ({ id, a: 'approve', b, arrow: true, label });
const wires = [wire('w-big', 'finance', 'over £1,000'), wire('w-small', 'pay', '£1,001 or less')];

const board = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return {
      rules: b.cards.flatMap(x => (x.id === 'rules' && x.type === 'note' ? [x.body ?? ''] : []))[0] ?? '',
      labels: Object.fromEntries(b.wires.map(w => [w.id, w.label ?? ''])),
    };
  });
const lines = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg')].map(m => ({
      who: [...m.classList].find(x => x === 'me' || x === 'myra') ?? '',
      text: m.firstChild?.textContent ?? '',
      lines: [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    })),
  );
const mine = async () => (await lines()).filter(m => m.who === 'me' && m.text.startsWith('Put these on the board'));
const builds = async () => (await lines()).filter(m => m.lines.some(x => x.startsWith('Read ')));
const flowOf = (e: typeof expensive, ...values: [string, number][]) => {
  const moves = e.moves.map(m =>
    values.some(([id]) => id === m.id) ? { ...m, if: { ...m.if, value: values.find(([id]) => id === m.id)?.[1] } } : m,
  );
  return `${JSON.stringify({ ...e, moves }, null, 2)}\n`;
};
const expensive = expenseCards();

// every protoBuild the page makes, with the changes it was sent
const spy = () =>
  page.evaluate(() => {
    const real = window.Fenmyr.protoBuild;
    const sent: unknown[] = [];
    Reflect.set(window, '__sent', sent);
    window.Fenmyr.protoBuild = a => {
      sent.push(Reflect.get(a, 'tries') ?? null);
      return real(a);
    };
  });
const sentTries = (): Promise<unknown[]> => page.evaluate(() => Reflect.get(window, '__sent'));

try {
  const dir = await page.evaluate(
    async ({ repo, cards, wires }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Expense', stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Expense',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards,
        wires,
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      return proto.dir;
    },
    { repo, cards, wires },
  );
  await frame.getByRole('heading', { level: 1, name: 'Leave request' }).waitFor({ timeout: 20000 });
  fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), flowOf(expensive));
  await page.click('[data-pv="refresh"]');
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor({ timeout: 20000 });
  await spy();

  // two changes, and the person says the second goes with its rule
  await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
  await panel.waitFor();
  assert.strictEqual(
    await panel.getByRole('button', { name: 'Put these on the board' }).count(),
    0,
    'nothing is tried yet',
  );
  await changeNumber(BIG, '5000');
  await changeNumber(SMALL, '5000');
  await click(conflict.getByRole('button', { name: 'Change the rule too' }));
  await conflict.waitFor({ state: 'detached' });
  const put = panel.getByRole('button', { name: 'Put these on the board' });
  assert.strictEqual(await put.count(), 1, 'a button under the list');
  const before = await board();

  // Myra's answer: the wires and the Rules note changed, and a build asked for
  const REQUEST =
    'Manager approves moves on to Finance checks over £5,000 and to Pay up to £5,000, and the rule says so.';
  standIn.answer({
    say: 'I’ve changed the cards.',
    wires: [
      { a: 'approve', b: 'finance', label: 'over £5,000' },
      { a: 'pay', b: 'approve', label: '£5,000 or less' },
    ],
    edit: [{ id: 'rules', body: 'Over £5,000 is paid only after finance approves.' }],
    build: { request: REQUEST },
  });
  // the build takes a second to end once it has written its file, as a real one does, so its block is seen part way
  standIn.next({
    files: { 'src/flow.json': flowOf(expensive, ['w-big', 5000]) },
    ms: 1000,
    reply: 'Built the Finance change.',
  });
  await click(put);

  await c.check(
    'one line in her chat says what is put on the board, and she is told the cards, wires and rule',
    async () => {
      await until(async () => (await mine()).length === 1 && standIn.asks().length === 1, 'the question is asked');
      const [line] = await mine();
      assert.match(line?.text ?? '', /^Put these on the board: .*over £5,000.*; .*£5,000/);
      assert.ok(!(line?.text ?? '').includes('From the cards'), 'her instructions are not the person’s line');
      const [prompt = ''] = standIn.asks();
      assert.match(prompt, /The person asked you: Put these on the board: /);
      assert.match(prompt, /1\. .* From the cards: approve, finance\./);
      assert.match(
        prompt,
        /2\. .* From the cards: approve, pay\. The rule goes too: “Over £1,000 is paid only after finance approves\.” \(cards rules\)\./,
      );
      assert.match(prompt, /"wires": \[\{"a": "card id", "b": "card id", "label": "the new words"\}\]/);
      assert.deepStrictEqual(await mine().then(m => m.length), 1, 'and only one line');
    },
  );

  await c.check('her answer changes both wires and the Rules note, and the build is sent both changes', async () => {
    await until(async () => (await board()).rules.startsWith('Over £5,000'), 'her answer lands');
    assert.deepStrictEqual((await board()).labels, { 'w-big': 'over £5,000', 'w-small': '£5,000 or less' });
    // a build being written lists what it read too, so its end is her line about it
    await until(async () => (await lines()).some(m => m.text === 'Built the Finance change.'), 'the build ends');
    assert.strictEqual((await sentTries()).length, 1);
    const [sent] = await sentTries();
    assert.ok(Array.isArray(sent) && sent.length === 2, `both changes went with the build: ${JSON.stringify(sent)}`);
  });

  await c.check('the one the build did not make is listed, in its block, in the record and in her line', async () => {
    const shown = async () => {
      const [b] = await builds();
      return { missed: b?.lines.filter(x => x.startsWith(MISSED)), buttons: b?.buttons };
    };
    await eventually(
      shown,
      { missed: [`${MISSED}Pay £5,000 or less`], buttons: ['Try again'] },
      { label: 'the block of the build that missed a change' },
    );
    const recorded = () => {
      const stored = JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', 'boards', 'pb.json'), 'utf8'));
      return (stored.chat ?? [])
        .flatMap((m: { acts?: { kind: string }[] }) => m.acts ?? [])
        .filter((a: { kind: string }) => a.kind === 'build')
        .at(-1)
        ?.end?.missed?.map((m: { what: string }) => m.what);
    };
    await eventually(recorded, ['Pay £5,000 or less'], { label: 'what the stored record says the build missed' });
  });

  await c.check('one Undo takes the wires and the Rules note back together', async () => {
    const reply = page.locator('#mcList .mc-msg', { hasText: 'I’ve changed the cards.' });
    await reply.locator('.m-acts button', { hasText: 'Undo' }).click();
    await until(async () => (await board()).rules === RULES, 'the Rules note is back');
    assert.deepStrictEqual(await board(), before, 'and the wires with it');
  });

  await c.check('Try again asks her for only that one, and its build, which makes it, says nothing more', async () => {
    const asks = standIn.asks().length;
    standIn.answer({
      say: 'It’s on the board.',
      wires: [{ a: 'approve', b: 'pay', label: '£5,000 or less' }],
      build: { request: 'Manager approves moves on to Pay up to £5,000.' },
    });
    standIn.next({
      files: { 'src/flow.json': flowOf(expensive, ['w-big', 5000], ['w-small', 5000]) },
      reply: 'Built the Pay change.',
    });
    await page.locator('#mcList .mc-msg .m-acts button', { hasText: 'Try again' }).click();
    await until(async () => standIn.asks().length === asks + 1, 'she is asked once more');
    const [again = ''] = (standIn.asks().slice(asks)[0] ?? '').split('Here is their board');
    assert.match(again, /The person asked you: Put these on the board: Pay £5,000 or less\n/);
    assert.match(again, /\n1\. Pay £5,000 or less \(Was £1,001 or less\)\. From the cards: approve, pay\./);
    assert.doesNotMatch(again, /\n2\. /, 'only the one that was missed');
    assert.doesNotMatch(again, /Finance checks over/);
    await until(async () => (await lines()).some(m => m.text === 'Built the Pay change.'), 'its build ends');
    const sent = (await sentTries())[1];
    assert.ok(Array.isArray(sent) && sent.length === 1, `only that change went with it: ${JSON.stringify(sent)}`);
    const [first, second] = await builds();
    assert.ok(!second?.lines.some(x => x.startsWith(MISSED)), JSON.stringify(second?.lines));
    assert.ok(!second?.buttons.includes('Try again'), 'nothing is left to try again');
    assert.ok(!first?.buttons.includes('Try again'), 'and the build before it can’t be tried again');
    assert.deepStrictEqual((await board()).labels, { 'w-big': 'over £1,000', 'w-small': '£5,000 or less' });
  });

  // what the frame says is handled in the order it is said, so a line it logs after changes it sent is proof it has dealt with them
  const frameSays = async (...messages: object[]) => {
    const handle = await page.locator('#pr-preview iframe').elementHandle();
    const f = await handle?.contentFrame();
    assert.ok(f, 'the preview has a frame');
    await f.waitForLoadState('load');
    await f.evaluate(all => {
      for (const m of all) parent.postMessage({ fenmyrPreview: true, ...m }, '*');
    }, messages);
  };
  const logs = (text: string) =>
    until(async () => (await page.locator('.pv-log').innerText()).includes(text), `the log says ${text}`);
  const one = { try: { kind: 'off', move: 'w-reject' }, what: 'Turn it off', was: '', cards: [], withRule: false };
  const tries = (n: number) => ({ type: 'tries', tries: Array.from({ length: n }, () => one) });

  await c.check('21 changes from the frame are refused with a line in the preview log, and ask nothing', async () => {
    const [asks, lines] = [standIn.asks().length, (await mine()).length];
    standIn.answer({ say: 'Noted.' });
    await frameSays(tries(21));
    await logs('More than 20 changes');
    assert.deepStrictEqual([standIn.asks().length, (await mine()).length], [asks, lines], 'nothing was asked');
    await frameSays(tries(20));
    await until(async () => (await mine()).length === lines + 1 && standIn.asks().length === asks + 1, '20 are asked');
  });

  await c.check('a frame that sends changes while a capture is shown asks nothing', async () => {
    const git = (...a: string[]) =>
      execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...a]);
    git('add', '-A');
    git('commit', '-qm', 'Expense');
    await page.click('[data-pv="capture"]');
    await page.waitForFunction(() => window.__fenmyr.curBoard().cards.some(x => x.type === 'image'));
    await page
      .locator('.card.image')
      .first()
      .evaluate(el => {
        const r = el.getBoundingClientRect(),
          at = { bubbles: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1 };
        el.dispatchEvent(new PointerEvent('pointerdown', at));
        el.dispatchEvent(new PointerEvent('pointerup', at));
      });
    await page.waitForFunction(() => !document.querySelector('.pv-then')?.hasAttribute('hidden'));
    const [asks, lines] = [standIn.asks().length, (await mine()).length];
    await frameSays(tries(1), { type: 'console', level: 'log', text: 'after the changes' });
    await logs('after the changes');
    assert.deepStrictEqual([standIn.asks().length, (await mine()).length], [asks, lines], 'nothing was asked');
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('PROCESS PUT ON BOARD OK');
