// A process prototype: chosen in the New prototype dialog, which puts the Code row away and says what a process is. It is
// made with the process kit in its src/, starts on the desktop device and is named a process in the chat's header, and
// its preview says there is nothing to run yet, with no tabs, until a build has written its flow, and then opens on Cases
// and has a card for each person under Walk. Myra can make one with
// "kind": "process", whatever stack she names, and anything else she says is screens. A missing code folder comes back
// with the kit in it. A new process board starts with the process welcome notes and its rules and design cards start as
// headings, where a screens board starts with its own notes and empty cards. Myra is told a process board is one, and a
// screens board is not.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROCESS_EXAMPLE, PROCESS_KEY, WELCOME_NOTES, welcomeFor } from '../src/web/proto/welcomeWords.ts';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { BLANK, buildFlow, waitForBlank } from './support/prototype.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

// a flow a build would write, for the preview to show once there is one
const leave: { name: string; people: { name: string }[] } = JSON.parse(
  fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8'),
);

const l = await launch({ claude: true });
const { page } = l;
const c = checks();
const { sentFor, send } = askStandIn(l);
const code = (dir: string, file: string) => path.join(repo, dir, file);
const kitFiles = ['src/flow.json', 'src/kit.json', 'src/engine/flow.ts', 'src/engine/parse.ts', 'src/App.tsx'];

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  }, repo);

  // the dialog: Screens by default, with the Code row; A process puts the Code row away and says what it is
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  await page.waitForSelector('#npWhat button.on');
  assert.strictEqual(await chosenIn(page, '#npWhat'), 'screens', 'a prototype starts as screens');
  assert.ok(await page.locator('#npCode').isVisible(), 'with its Code row');
  assert.strictEqual(await page.locator('#npName').getAttribute('placeholder'), 'Checkout flow');
  const screensNote = await page.locator('#npNote').textContent();
  assert.match(screensNote ?? '', /React suits screens/);
  await pillsIn(page, '.tdlg', 'the dialog for screens');

  await page.click('#npWhat [data-v="process"]');
  assert.strictEqual(await chosenIn(page, '#npWhat'), 'process');
  assert.ok(!(await page.locator('#npCode').isVisible()), 'a process has no Code row');
  assert.strictEqual(
    await page.locator('#npNote').textContent(),
    'A process: people, steps and the messages between them, which you can walk through case by case.',
  );
  assert.strictEqual(
    await page.locator('#npName').getAttribute('placeholder'),
    'Expense approval',
    'a process suggests a process’s name',
  );
  await pillsIn(page, '.tdlg', 'the dialog for a process');

  await page.click('#npWhat [data-v="screens"]');
  assert.ok(await page.locator('#npCode').isVisible(), 'screens bring the Code row back');
  assert.strictEqual(await page.locator('#npNote').textContent(), screensNote, 'and its note');
  assert.strictEqual(await page.locator('#npName').getAttribute('placeholder'), 'Checkout flow', 'and its name');
  await pillsIn(page, '.tdlg', 'the dialog for screens again');
  await page.click('#npStack [data-v="html"]');
  await page.click('#npWhat [data-v="process"]');
  await page.click('#npWhat [data-v="screens"]');
  assert.strictEqual(
    await chosenIn(page, '#npStack'),
    'react',
    'a process is React, so the stack it was moved off is not kept',
  );
  await page.click('#npWhat [data-v="process"]');
  await page.fill('#npName', 'Leave flow');
  await page.click('#npOk');
  await quiet(page, { motion: false });

  const board = await page.evaluate(() => window.__fenmyr.curBoard());
  assert.ok(board?.kind === 'prototype', 'the new board is a prototype');
  assert.deepStrictEqual(board.proto, {
    dir: 'prototypes/leave-flow',
    stack: 'react',
    kind: 'process',
    device: 'desktop',
  });
  // its first cards are the process notes and skeletons, not the screens ones
  const welcomed = (b: typeof board) => ({
    notes: b.cards.filter(c => c.type === 'note').map(c => c.title),
    docs: b.cards.flatMap(c => (c.type === 'doc' ? [[c.role, c.body]] : [])),
    stamps: b.cards.filter(c => c.type === 'stamp').length,
  });
  const starts = welcomeFor('process');
  assert.deepStrictEqual(
    welcomed(board),
    {
      // Myra's three, and beside the second what each part of a step is for and the example step
      notes: [...starts.notes.map(n => n.title), PROCESS_KEY.title, PROCESS_EXAMPLE.title],
      docs: [
        ['rules', starts.rules],
        ['design', starts.design],
      ],
      stamps: 1,
    },
    'a process board starts with the process notes and the two steps beside them, and rules and design cards that start as headings',
  );
  const saved = JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${board.id}.json`), 'utf8'));
  assert.strictEqual(saved.proto.kind, 'process', 'the kind is saved with the board');
  for (const f of kitFiles) assert.ok(fs.existsSync(code('prototypes/leave-flow', f)), `${f} is there`);
  assert.strictEqual(
    fs.readFileSync(code('prototypes/leave-flow', 'src/flow.json'), 'utf8'),
    fs.readFileSync('src/kit/process/flow.json', 'utf8'),
    'it starts with the kit’s flow, which has no process in it',
  );
  assert.strictEqual(await page.locator('#mcStack').textContent(), 'Prototype · Process');

  // the preview runs the kit's page, which says there is nothing to run yet and what to do, and has no views to open
  const frame = page.frameLocator('#pr-preview iframe');
  await waitForBlank(page);
  assert.strictEqual(await frame.locator('h1').textContent(), BLANK);
  assert.strictEqual(
    await frame.locator('main p').textContent(),
    'Put the process on the board as notes, sections and wires, then ask Myra to build it.',
    'it says what to do',
  );
  assert.strictEqual(await frame.getByRole('tab').count(), 0, 'with no tabs');
  assert.strictEqual(await frame.getByRole('button').count(), 0, 'and nothing to press');
  assert.strictEqual(await frame.locator('table').count(), 0, 'and no case to read');

  // once a build has written its flow the page is the kit's views: the flow's name, opening on Cases, and each person
  // under Walk
  await buildFlow(page, repo, board.proto.dir, fs.readFileSync('tests/fixtures/flow/leave.flow.json'), leave.name);
  assert.strictEqual(await frame.locator('h1').textContent(), leave.name);
  assert.strictEqual(await frame.getByRole('tab', { name: 'Cases' }).getAttribute('aria-selected'), 'true');
  // the preview is scaled to fit its pane, which a click Playwright aims inside a frame doesn't allow for
  await frame.getByRole('tab', { name: 'Walk through' }).dispatchEvent('click');
  assert.deepStrictEqual(
    await frame.getByRole('article').evaluateAll(all => all.map(a => a.getAttribute('aria-label'))),
    leave.people.map(p => p.name),
    'a card for each person',
  );

  // the preview's Point names an element of the page's code, which a process's builder doesn't change
  await c.check('a process board’s preview has no Point button, with its other buttons there', async () => {
    assert.strictEqual(await page.locator('#pr-preview [data-pv="point"]').count(), 0);
    for (const b of ['capture', 'spec', 'refresh', 'open'])
      assert.strictEqual(await page.locator(`#pr-preview [data-pv="${b}"]`).count(), 1, `${b} is there`);
  });
  await c.check('and a frame that says it was pointed at something is not taken for it', async () => {
    await frame
      .locator('h1')
      .evaluate(h1 =>
        h1.ownerDocument.defaultView?.parent.postMessage(
          { fenmyrPreview: true, type: 'point', selector: 'h1', text: 'x', at: '' },
          '*',
        ),
      );
    await quiet(page, { motion: false });
    assert.strictEqual(await page.inputValue('#mcInput'), '');
  });

  // a code folder that is gone comes back with the kit in it, since the board says it is a process
  fs.rmSync(path.join(repo, 'prototypes/leave-flow'), { recursive: true });
  await page.evaluate(id => window.__fenmyr.openBoard(id), board.id);
  await quiet(page, { motion: false });
  await page.locator('#mcList .m-acts button', { hasText: 'Bring it back' }).last().click();
  await quiet(page, { motion: false });
  for (const f of kitFiles) assert.ok(fs.existsSync(code('prototypes/leave-flow', f)), `${f} came back`);

  // Myra: kind "process" makes one whatever stack she names, and any other kind is screens
  const made = (reply: { name: string; stack?: string; kind?: string }) =>
    page
      .evaluate(
        r => window.__fenmyr.applyMyra({ say: 'Made it.', newPrototype: { project: 'Acme', ...r } }, 'make one'),
        reply,
      )
      .then(async () => {
        await quiet(page, { motion: false });
        return page.evaluate(() => window.__fenmyr.curBoard());
      });
  const hiring = await made({ name: 'Hiring', kind: 'process' });
  assert.ok(hiring?.kind === 'prototype');
  assert.deepStrictEqual(hiring.proto, {
    dir: 'prototypes/hiring',
    stack: 'react',
    kind: 'process',
    device: 'desktop',
  });
  for (const f of kitFiles) assert.ok(fs.existsSync(code('prototypes/hiring', f)), `Myra’s process has ${f}`);
  const html = await made({ name: 'Onboarding', stack: 'html', kind: 'process' });
  assert.ok(html?.kind === 'prototype');
  assert.deepStrictEqual([html.proto.stack, html.proto.kind], ['react', 'process'], 'a process is never plain HTML');
  // Myra is told this board is a process, and reads its cards that way
  const q = 'what do you read here?';
  await send(q);
  const onProcess = (await sentFor(q)).prompt;
  assert.match(onProcess, /"prototype":\{[^}]*"kind":"process"/, 'the board she is shown says it is a process');
  assert.ok(onProcess.includes('PROCESS BOARD:'), 'and she is told how to read one');
  assert.ok(onProcess.includes('a step with nobody to do it'), 'to ask about what is missing');
  const screens = await made({ name: 'Landing', stack: 'html', kind: 'flowchart' });
  assert.ok(screens?.kind === 'prototype');
  assert.deepStrictEqual(screens.proto, { dir: 'prototypes/landing', stack: 'html' }, 'any other kind is screens');
  assert.ok(!fs.existsSync(code('prototypes/landing', 'src/engine')), 'and has no kit');
  assert.deepStrictEqual(
    welcomed(screens),
    {
      notes: WELCOME_NOTES.map(n => n.title),
      docs: [
        ['rules', undefined],
        ['design', undefined],
      ],
      stamps: 1,
    },
    'screens start with their own notes and empty rules and design cards',
  );
  await c.check('a screens board’s preview still has its Point button', async () => {
    await page.locator('#pr-preview [data-pv="refresh"]').waitFor();
    assert.strictEqual(await page.locator('#pr-preview [data-pv="point"]').count(), 1);
  });
  const q2 = 'and what do you read here?';
  await send(q2);
  const onScreens = (await sentFor(q2)).prompt;
  assert.ok(!onScreens.includes('PROCESS BOARD:'), 'she is not told to read screens as a process');
  assert.doesNotMatch(onScreens, /"kind":"process"/, 'and the board she is shown does not say so');
  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS PROTOTYPE OK');
