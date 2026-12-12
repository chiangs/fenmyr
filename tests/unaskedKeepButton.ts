// The button a process build leaves when it put back parts of its flow that no changed card asked for, in the app. Two builds
// on a process prototype whose board has two notes: the second changes one note and, with it, rewords the message of the
// other. The block says it put that message back, the flow on disk has it as it was, and the block offers Keep the build's
// version, which brings the build's flow back as the builder wrote it, says so, goes, and keeps what it says once the board
// is stored.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { ChatMsg } from '../src/shared/chat.ts';
import type { Card } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-unasked-button-');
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

const flow = (ask: string, paid: string) =>
  `${JSON.stringify(
    {
      v: 1,
      name: 'Leave',
      people: [{ id: 'sam', name: 'Sam', cards: ['ask'] }],
      steps: [{ id: 'ask', name: 'Ask', by: 'sam', takes: 1, cards: ['ask'] }],
      ends: [{ id: 'paid', name: 'Paid', cards: ['pay'] }],
      moves: [{ id: 'm-ask', from: 'ask', to: 'paid', cards: ['ask', 'pay'] }],
      messages: [
        { id: 'm-new', to: 'sam', via: 'email', on: { enter: 'ask' }, subject: ask, text: 'Hello.', cards: ['ask'] },
        { id: 'm-paid', to: 'sam', via: 'email', on: { end: 'paid' }, subject: paid, text: 'Done.', cards: ['pay'] },
      ],
    },
    null,
    2,
  )}\n`;
const FIRST = flow('New leave request', 'Leave booked');
const SECOND = flow('A request is waiting', 'Your leave is booked');
const KEPT = flow('A request is waiting', 'Leave booked');
const KEEP = 'Keep the build’s version';

const note = (id: string, y: number, title: string): Card => ({ id, type: 'note', x: 0, y, w: 220, h: 140, title });
let dir = '';
const file = () => fs.readFileSync(path.join(repo, dir, 'src/flow.json'), 'utf8');
const texts = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg')].map(m => m.firstChild?.textContent ?? ''));
const lines = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.bare')].map(m => ({
      lines: [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    })),
  );
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${JSON.stringify(await lines())}`);
};
const build = async (request: string, files: Record<string, string>) => {
  standIn.next({ files, reply: `Done: ${request}` });
  await page.evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, r), request);
  await until(async () => (await texts()).includes(`Done: ${request}`), `“${request}” lands`);
};
const last = async () => (await lines()).at(-1) ?? { lines: [], buttons: [] };

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  dir = await page.evaluate(
    async ({ repo, notes }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Leave', stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Leave',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards: notes,
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      return proto.dir;
    },
    { repo, notes: [note('ask', 0, 'Ask for leave'), note('pay', 300, 'Paid')] },
  );
  await build('First', { 'src/flow.json': FIRST });
  assert(!(await last()).lines.some(x => x.includes('no changed card asked')), 'the first build says nothing of it');

  await page.evaluate(() =>
    window.__fenmyr.applyMyra(
      { say: 'Edited it.', edit: [{ id: 'ask', body: 'Ask for leave in the portal' }] },
      'edit',
    ),
  );
  await build('Second', { 'src/flow.json': SECOND });

  await c.check(
    'the block says what it put back, the flow has it as it was, and Keep the build’s version is offered',
    async () => {
      assert(
        (await last()).lines.includes('I put back 1 part no changed card asked for: the message Leave booked'),
        JSON.stringify(await last()),
      );
      assert.strictEqual(file(), KEPT, 'the message is back, and the one whose card changed is as it was written');
      await until(async () => (await last()).buttons.includes(KEEP), 'the button shows');
    },
  );

  await c.check('Keep the build’s version brings the flow back as written, says so and goes', async () => {
    await page.locator('#mcList .mc-msg.bare .m-acts button', { hasText: KEEP }).last().click();
    // git takes the file away before it writes the other version, so a read between the two finds none and reads again
    await eventually(file, SECOND, { timeout: 30000, label: 'the flow, as the builder wrote it' });
    await until(
      async () => (await last()).lines.some(x => x.startsWith('I kept the build’s version of 1 part')),
      'kept',
    );
    assert(!(await last()).buttons.includes(KEEP), 'the button went');
  });

  await c.check('it is kept in the stored record', async () => {
    await quiet(page, { motion: false });
    const stored = JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', 'boards', 'pb.json'), 'utf8'));
    const built = (stored.chat ?? [])
      .flatMap((m: ChatMsg) => m.acts ?? [])
      .filter((a: { kind: string }) => a.kind === 'build')
      .at(-1);
    assert.strictEqual(built?.end?.unasked?.kind, 'back');
    assert.strictEqual(built.end.unasked.kept, true);
    assert(
      built.end.files.some((f: { path: string }) => f.path === 'src/flow.json'),
      'and its files are counted as the build wrote them',
    );
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('UNASKED KEEP BUTTON OK');
