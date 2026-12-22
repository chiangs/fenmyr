// Put spec on board, in a process prototype's preview bar: the process, written as a spec, goes on the board as one doc card.
// The card is a printout and says so in a note under its heading: when it was made, that editing it changes nothing, and
// that changes are asked of Myra in the chat. A second press updates that card in place, with one note of the new time,
// Undo takes a press back, a card deleted since is made again, and a frame that sends a spec nobody asked for (or a second
// one, or one past 200 KB) changes nothing. A flow that has problems, and one that has no process in it yet, have no spec
// to put on the board and each says so in its own words. Run on the expense flow in tests/fixtures/flow, put in as the
// prototype's src/flow.json and picked up by Refresh.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Frame } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { buildFlow, waitForBlank } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-spec-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
const expense = fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8');

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const button = page.locator('[data-pv="spec"]');

type Doc = { id: string; title: string; body: string };
const docs = () =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      .cards.flatMap(c => (c.type === 'doc' ? [{ id: c.id, title: c.title ?? '', body: c.body ?? '' }] : [])),
  );
const remembered = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b.kind === 'prototype' ? (b.proto.spec ?? null) : null;
  });
const only = async (): Promise<Doc> => {
  const found = await docs();
  assert.strictEqual(found.length, 1, `one doc card, not ${found.length}`);
  const [doc] = found;
  assert.ok(doc);
  return doc;
};
const inFrame = async (): Promise<Frame> => {
  const handle = await page.locator('#pr-preview iframe').elementHandle();
  const f = await handle?.contentFrame();
  assert.ok(f, 'the preview has a frame');
  return f;
};
const press = async () => {
  await button.click();
  await quiet(page, { motion: false });
};
const undo = async () => {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press('Control+z');
  await quiet(page, { motion: false });
};
const said = () => page.evaluate(() => window.__fenmyr.said().map(s => s.text));
// The preview's frame becomes a page that isn't the kit's, which answers the question with the texts it is given, in order,
// and stays that until the preview is built again.
const answerWith = async (texts: string[]) => {
  await page.evaluate(() => {
    const f = document.querySelector('#pr-preview iframe');
    if (f instanceof HTMLIFrameElement) f.src = 'about:blank';
  });
  const f = await inFrame();
  await f.waitForURL('about:blank');
  await f.evaluate(texts => {
    addEventListener('message', e => {
      if (!e.data?.fenmyrSpec) return;
      for (const text of texts) parent.postMessage({ fenmyrPreview: true, type: 'spec', text }, '*');
    });
  }, texts);
};
const LIMIT = 'flow.moves.w-small.value';
// The card is a printout and says so right under its heading: a blockquote with when it was made, that editing it changes
// nothing, and where changes are asked for. It is the only one, and made just now.
const NOTE =
  /^> A snapshot of the process as the preview showed it on (\d{1,2} [A-Z][a-z]+ \d{4}) at (\d\d:\d\d)\. Editing it here changes nothing: ask Myra in the chat for changes, and press Put spec on board again for a fresh one\.$/;
const snapshotLine = (body: string, heading: string) => {
  const lines = body.split('\n');
  assert.strictEqual(lines[0], `# ${heading}`, 'the heading is first');
  assert.strictEqual(lines[1], '', 'a blank line after it');
  const [, day, time] = NOTE.exec(lines[2] ?? '') ?? [];
  assert.ok(day && time, `the note is under the heading: ${lines[2]}`);
  assert.strictEqual(lines[3], '', 'and a blank line after the note');
  assert.strictEqual(body.split('A snapshot of the process').length, 2, 'there is one note');
  const made = new Date(`${day} ${time}`).getTime();
  assert.ok(Math.abs(Date.now() - made) < 5 * 60_000, `made just now, not ${day} ${time}`);
};
const rebuild = async (name: string) => {
  const dir = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b.kind === 'prototype' ? b.proto.dir : '';
  });
  const flow: unknown = JSON.parse(expense);
  assert.ok(typeof flow === 'object' && flow !== null);
  fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), JSON.stringify({ ...flow, name }));
  await page.click('[data-pv="refresh"]');
  await frame.getByRole('heading', { level: 1, name }).waitFor({ timeout: 20000 });
};

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  const dir = await page.evaluate(
    async ({ repo }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Expense', stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: 'Expense',
        name: 'Expense',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      return proto.dir;
    },
    { repo },
  );
  await page.evaluate(id => window.__fenmyr.openBoard(id), 'Expense');
  // the builder's work: the expense flow, and a control naming the largest amount a manager approves alone
  const tweaksFile = path.join(repo, dir, 'src/tweaks.json');
  const control = {
    kind: 'number',
    label: 'Manager approves alone up to',
    min: 0,
    max: 5000,
    step: 1,
    unit: '',
    value: 1001,
  };
  fs.writeFileSync(
    tweaksFile,
    JSON.stringify({ ...JSON.parse(fs.readFileSync(tweaksFile, 'utf8')), [LIMIT]: control }),
  );
  await buildFlow(page, repo, dir, expense, 'Expense approval');

  const c = checks();
  let first = '';

  await c.check('only a process prototype has the button, and it says what it does', async () => {
    assert.strictEqual(await button.textContent(), 'Put spec on board');
    assert.match(
      (await button.getAttribute('data-tip')) ?? '',
      /^Put a snapshot of this process on the board as a doc card, or refresh the one put there before$/,
    );
  });

  await c.check('a frame that sends a spec nobody asked for makes no card', async () => {
    await (await inFrame()).evaluate(() =>
      parent.postMessage({ fenmyrPreview: true, type: 'spec', text: '# Nobody asked' }, '*'),
    );
    await quiet(page, { motion: false });
    assert.deepStrictEqual(await docs(), []);
    assert.strictEqual(await remembered(), null);
  });

  await c.check('the first press makes one doc card, with the spec as its body, and remembers it', async () => {
    await press();
    const doc = await only();
    assert.strictEqual(doc.title, 'Expense approval spec');
    assert.ok(doc.body.startsWith('# Expense approval\n'), `it starts with the heading: ${doc.body.slice(0, 40)}`);
    assert.ok(doc.body.includes('Taxi and hotel'), 'and holds the cases');
    assert.strictEqual(await remembered(), doc.id, 'the prototype remembers its card');
    first = doc.id;
    snapshotLine(doc.body, 'Expense approval');
    assert.strictEqual(await page.locator(`.card[data-id="${doc.id}"]`).count(), 1, 'it is on the board');
    assert.deepStrictEqual(await said(), [], 'Myra says nothing: the card is the answer');
  });

  await c.check('a spec the page sends after the answer, or twice, is ignored', async () => {
    await (await inFrame()).evaluate(() =>
      parent.postMessage({ fenmyrPreview: true, type: 'spec', text: '# Late' }, '*'),
    );
    await quiet(page, { motion: false });
    assert.ok((await only()).body.startsWith('# Expense approval\n'), 'the card is as it was');
  });

  await c.check('a later press updates the same card, with the new heading', async () => {
    await rebuild('Expense approval, second go');
    await press();
    const doc = await only();
    assert.strictEqual(doc.id, first, 'the same card');
    assert.strictEqual(doc.title, 'Expense approval, second go spec');
    assert.ok(doc.body.startsWith('# Expense approval, second go\n'));
    snapshotLine(doc.body, 'Expense approval, second go');
    assert.strictEqual(await remembered(), first);
  });

  await c.check('the card shows the spec, tables and all, when it is opened', async () => {
    // opened as a double-click opens it; the card itself may be under a panel in so narrow a board column
    await page.evaluate(id => window.__fenmyr.startEdit(id, '.cic'), first);
    await page.waitForFunction(() => document.getElementById('docview')?.classList.contains('on'));
    const body = page.locator('#dvBody .ProseMirror');
    await body.locator('h1').waitFor();
    assert.strictEqual(await body.locator('h1').first().textContent(), 'Expense approval, second go');
    assert.ok((await body.locator('table').count()) >= 3, 'its tables are tables');
    assert.ok((await body.locator('td', { hasText: 'Taxi and hotel' }).count()) > 0, 'and hold its cases');
    const quote = body.locator('blockquote');
    assert.strictEqual(await quote.count(), 1, 'with its note drawn as a quote');
    assert.match(
      (await quote.textContent()) ?? '',
      /^A snapshot of the process as the preview showed it on .* at \d\d:\d\d\./,
    );
    assert.ok((await body.locator('h1 + blockquote').count()) === 1, 'right under the heading');
    await page.click('#dvBack');
    await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('on'));
    await quiet(page, { motion: false });
  });

  await c.check('Undo takes a press back in one step: the card has its old body', async () => {
    await undo();
    const doc = await only();
    assert.strictEqual(doc.id, first);
    assert.ok(doc.body.startsWith('# Expense approval\n'), `the old body is back: ${doc.body.slice(0, 40)}`);
    assert.strictEqual(doc.title, 'Expense approval spec');
  });

  await c.check('the spec is of the flow as the controls set it', async () => {
    assert.ok((await only()).body.includes('£1,001 or less'), 'as the flow has it');
    await page.locator(`.pv-knobs input[data-k="${LIMIT}"]`).evaluate(i => {
      if (!(i instanceof HTMLInputElement)) return;
      i.value = '1000';
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // the views have it before the spec is asked for
    await frame.getByText('6 cases · 1 waited past a reminder').waitFor();
    await press();
    const { body } = await only();
    assert.ok(body.includes('£1,000 or less') && !body.includes('£1,001 or less'), 'with the limit moved to 1000');
    await page.click('.kb-reset');
    await frame.getByText('6 cases · 1 breaks a rule').first().waitFor();
    await press();
    assert.ok((await only()).body.includes('£1,001 or less'), 'and with Reset, as the flow has it');
  });

  await c.check('a change only being tried stays out of the spec, since the board doesn’t say it yet', async () => {
    const panel = frame.locator('aside[aria-label="Try a change"]');
    await frame.getByRole('tab', { name: 'Cases', exact: true }).dispatchEvent('click');
    await frame.getByRole('button', { name: 'Try a change', exact: true }).dispatchEvent('click');
    await panel.getByRole('button', { name: 'Change a number' }).dispatchEvent('click');
    const form = frame.getByRole('form', { name: 'Change a number' });
    await form
      .getByLabel('What to change')
      .selectOption({ label: 'Manager approves → Pay, after Approve, when Amount is £1,001 or less' });
    await form.getByLabel('Amount').fill('5000');
    await form.getByRole('button', { name: 'Try this' }).dispatchEvent('click');
    await panel.locator('ol > li').first().waitFor();
    await press();
    const { body } = await only();
    assert.ok(
      body.includes('£1,001 or less') && !body.includes('£5,000 or less'),
      'the spec is the flow without the try',
    );
    await panel.getByRole('button', { name: 'Undo' }).first().dispatchEvent('click');
    await panel.locator('ol > li').waitFor({ state: 'detached' });
  });

  await c.check('with the card deleted, a press makes a new one', async () => {
    await page.evaluate(id => {
      const b = window.__fenmyr.curBoard();
      b.cards = b.cards.filter(x => x.id !== id);
      window.__fenmyr.renderAll();
    }, first);
    await rebuild('Expense approval, third go');
    await press();
    const doc = await only();
    assert.notStrictEqual(doc.id, first, 'a different card');
    assert.ok(doc.body.startsWith('# Expense approval, third go\n'));
    assert.strictEqual(await remembered(), doc.id, 'and it is the one remembered now');
  });

  await c.check('a page that answers twice is heard once', async () => {
    await answerWith(['# First answer', '# Second answer']);
    await press();
    assert.ok((await only()).body.startsWith('# First answer'));
  });

  await c.check('a page that answers with more than 200 KB is refused, in the preview log', async () => {
    const before = (await only()).body;
    await rebuild('Expense approval, fourth go');
    await answerWith(['x'.repeat(200_001)]);
    await press();
    assert.strictEqual((await only()).body, before, 'the card is as it was');
    const log = await page.locator('#pr-preview .pv-log').innerText();
    assert.match(log, /over 200 KB/);
  });

  await c.check('a page that is silent for 3 s changes nothing, and its late answer is ignored', async () => {
    const before = (await only()).body;
    await answerWith([]);
    await button.click();
    // waits for the real 3 s the question is given
    await page.waitForFunction(() => window.__fenmyr.said().some(s => s.text.includes('in time')), null, {
      timeout: 10000,
    });
    await (await inFrame()).evaluate(() =>
      parent.postMessage({ fenmyrPreview: true, type: 'spec', text: '# Too late' }, '*'),
    );
    await quiet(page, { motion: false });
    assert.strictEqual((await only()).body, before, 'the card is as it was');
  });

  await c.check('a blank flow has no spec to put on the board, and says it has no process yet', async () => {
    const before = (await only()).body;
    const told = (await said()).length;
    fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), fs.readFileSync('src/kit/process/flow.json'));
    await page.click('[data-pv="refresh"]');
    await waitForBlank(page);
    await press();
    assert.strictEqual((await only()).body, before, 'the card is as it was');
    assert.deepStrictEqual(
      (await said()).slice(told),
      ['There’s no process to put on the board yet. Ask me to build it first.'],
      'in words of its own, not the ones for a flow with problems',
    );
  });

  await c.check('a flow with problems has no spec to put on the board', async () => {
    const before = (await only()).body;
    const told = (await said()).length;
    const broken = { v: 1, name: 'Broken', steps: [{ id: 'a', name: 'A', by: 'nobody' }] };
    fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), JSON.stringify(broken));
    await page.click('[data-pv="refresh"]');
    await frame.getByRole('heading', { level: 1, name: 'flow.json has problems' }).waitFor({ timeout: 20000 });
    await press();
    assert.strictEqual((await only()).body, before, 'the card is as it was');
    assert.deepStrictEqual((await said()).slice(told), [
      'There’s no spec to put on the board while flow.json has problems.',
    ]);
  });

  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS SPEC OK');
