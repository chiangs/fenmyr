// Limits, how often a choice is made and shorter ways, tried from a process prototype's preview and put on the board. On the
// pilots flow with the cards its parts would come from, a stand-in Myra and a stand-in builder: each of the three forms is
// reached and filled in by the keyboard alone (Legal handles 6 a week; Send back for detail 15% of the time; half of the ideas
// passed on at assessment go straight to Pilot approved as "Low risk"), each is said in the list with what it replaces and what
// the example cases leave alone, a way that can't be made says why in its form and can't be sent, and Put these on the board
// asks Myra with the cards, the words a later build reads back and the wire to draw. A builder that writes all three is
// recognised by the check after the build, which has nothing to say about it.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import type { Try } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import type { Card } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { flowCards } from './support/flowCards.ts';
import { launch } from './support/launch.ts';
import { buildFlow, freshRepo } from './support/prototype.ts';
import { readFlow } from './support/readFlow.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-try-volume-');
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

const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const click = (where: Locator) => where.dispatchEvent('click');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const panel = frame.locator('aside[aria-label="Try a change"]');
const tries = panel.locator('ol > li');
const said = async () => (await texts(tries)).map(t => t.replace(/ Undo$/, '').replace(/Undo /, ''));

const { flow: pilots, cards: stepCards, wires } = flowCards('pilots');
const note = (id: string, x: number, title: string): Card => ({ id, type: 'note', x, y: 900, w: 220, h: 140, title });
const cards: Card[] = [
  ...stepCards,
  note('lane-legal', 0, 'Legal'),
  note('legal-load', 300, 'Legal handles 3 a week'),
  note('triage-sent-back', 600, 'About a third are sent back'),
];

const LEGAL: Try = { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 6, per: 'week' } };
const SHARE: Try = { kind: 'share', step: 'triage', choice: 'Send back for detail', of: 0.15 };
const LOW: Try = { kind: 'route', step: 'assessment', choice: 'Pass on', to: 'approved', words: 'Low risk', of: 0.5 };

// the flow a builder would write for all three: Legal's number, the share on the wire, and the new wire with its share
const built = JSON.stringify(
  {
    ...pilots,
    people: pilots.people.map((p: { id: string }) =>
      p.id === 'legal' ? { ...p, handles: { cases: 6, per: 'week', cards: ['legal-load'] } } : p,
    ),
    moves: [
      ...pilots.moves.map((m: { id: string }) => {
        if (m.id === 'triage-detail') return { ...m, share: { of: 0.15, cards: ['triage-sent-back'] } };
        if (m.id === 'assess-security') return { ...m, share: { of: 0.425, cards: [] } };
        return m;
      }),
      {
        id: 'assess-low-risk',
        from: 'assessment',
        to: 'approved',
        choice: 'Low risk',
        share: { of: 0.425, cards: [] },
        cards: ['assessment-step', 'approved-end'],
      },
    ],
  },
  null,
  2,
);

// the keyboard from the button that opens a form to its first field, through the buttons for the other changes
const reach = async (to: Locator) => {
  for (let i = 0; i < 16 && !(await to.evaluate(x => x === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  assert.ok(await to.evaluate(x => x === document.activeElement), 'Tab reaches it');
};
const openForm = async (name: string) => {
  const kind = panel.getByRole('button', { name, exact: true });
  await kind.focus();
  await page.keyboard.press('Enter');
  const form = frame.getByRole('form', { name });
  await form.waitFor();
  return form;
};
const typeNumber = async (field: Locator, text: string) => {
  await reach(field);
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
};

try {
  const dir = await page.evaluate(
    async ({ repo, cards, wires }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Pilots', stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Pilots',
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
  await buildFlow(page, repo, dir, `${JSON.stringify(pilots, null, 2)}\n`, 'AI pilot ideas');
  const opener = frame.getByRole('button', { name: 'Try a change', exact: true });
  await opener.focus();
  await page.keyboard.press('Enter');
  await panel.waitFor();

  await c.check('the three ways are offered, and a form for each is reached by the keyboard', async () => {
    const offered = await texts(panel.getByRole('button'));
    for (const name of [
      'Change what someone takes on',
      'Change how often a choice is made',
      'Send some cases a shorter way',
    ])
      assert.ok(offered.includes(name), `${name} is offered: ${offered.join(' | ')}`);
    assert.strictEqual(await panel.getByRole('button', { name: 'Change what someone takes on' }).isDisabled(), false);
  });

  await c.check('Legal handles 6 a week: a limit is added from its form, by the keyboard alone', async () => {
    const form = await openForm('Change what someone takes on');
    const who = form.getByLabel('Who', { exact: true });
    await reach(who);
    assert.deepStrictEqual((await texts(who.locator('option'))).slice(0, 2), [
      'Idea owner · Whoever had the idea',
      'Triage team · Triage',
    ]);
    await page.keyboard.type('Legal');
    assert.strictEqual(await who.inputValue(), 'legal', 'typing a name picks it');
    assert.strictEqual(await form.getByLabel('How many').inputValue(), '3', 'it starts from what they take on now');
    await typeNumber(form.getByLabel('How many'), '6');
    assert.match(
      await form.getByRole('paragraph').filter({ hasText: 'handles 6' }).innerText(),
      /^Legal handles 6 a week\./,
    );
    await page.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
    assert.deepStrictEqual(await said(), [
      'Legal handles 6 a week Was 3 a week A limit holds only when many cases share one clock, so Cases and Time don’t change. Simulate does.',
    ]);
  });

  await c.check('Send back for detail 15% of the time: a share is added, the others make room', async () => {
    const form = await openForm('Change how often a choice is made');
    const choice = form.getByLabel('Choice', { exact: true });
    await reach(choice);
    assert.ok((await texts(choice.locator('option'))).includes('Triage the idea: Send back for detail, now 35%'));
    await page.keyboard.type('Triage the idea: Send');
    assert.strictEqual(await form.getByLabel('How often (per cent)').inputValue(), '35');
    await typeNumber(form.getByLabel('How often (per cent)'), '15');
    assert.match(
      await form.getByRole('paragraph').filter({ hasText: '15%' }).innerText(),
      /Pass on goes from 45% to 65%/,
    );
    await page.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
    const [, second = ''] = await said();
    assert.match(second, /^Send back for detail 15% of the time Was 35% The example cases keep their choices/);
  });

  await c.check('half of the ideas passed on at assessment go to Pilot approved, as Low risk', async () => {
    const form = await openForm('Send some cases a shorter way');
    const step = form.getByLabel('Step', { exact: true });
    await reach(step);
    await page.keyboard.type('Assess');
    const from = form.getByLabel('Of those that');
    await reach(from);
    await page.keyboard.type('Pass on');
    assert.strictEqual(await from.inputValue(), 'Pass on');
    const to = form.getByLabel('Go straight to');
    await reach(to);
    await page.keyboard.type('Pilot approved');
    assert.strictEqual(await to.inputValue(), 'approved');
    await typeNumber(form.getByLabel('How many (per cent)'), '50');
    await reach(form.getByLabel('Their words'));
    await page.keyboard.type('Low risk');
    await page.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
    const [, , third = ''] = await said();
    assert.match(
      third,
      /^Half of the ideas that take “Pass on” at Assess the pilot go straight to Pilot approved, as “Low risk” Went on to Review its security The example cases keep their choices, so Cases and Time show no difference until a case picks the new way\. Simulate does\.$/,
    );
  });

  await c.check('a way the engine can’t make says why in its form and can’t be sent', async () => {
    const form = await openForm('Send some cases a shorter way');
    await form.getByLabel('Step', { exact: true }).selectOption({ label: 'Assess the pilot · Assessment team' });
    await form.getByLabel('Their words').fill('Pass on');
    await form.getByLabel('How many (per cent)').fill('50');
    assert.match(
      await form.getByRole('paragraph').filter({ hasText: 'already has a choice' }).innerText(),
      /^It already has a choice “Pass on”\.$/,
    );
    assert.ok(await form.getByRole('button', { name: 'Try this' }).isDisabled(), 'Try this waits');
    await click(form.getByRole('button', { name: 'Cancel' }));
    await form.waitFor({ state: 'detached' });
    assert.strictEqual(await tries.count(), 3, 'nothing was added');
  });

  await c.check(
    'Put these on the board asks Myra with the cards, the words to read back and the wire to draw',
    async () => {
      standIn.answer({
        say: 'I’ve put them on the board.',
        edit: [{ id: 'legal-load', title: 'Legal handles 6 a week' }],
        wires: [{ a: 'triage', b: 'detail', label: 'Send back for detail, 15%' }],
        connect: [{ a: 'assessment', b: 'approved', kind: 'flow', arrow: 'end', label: 'Low risk, 42.5%' }],
        build: {
          request:
            'Legal handles 6 a week; Send back for detail 15%; half of the passed on ideas go to Pilot approved.',
        },
      });
      standIn.next({ files: { 'src/flow.json': `${built}\n` }, reply: 'Built the three changes.' });
      await click(panel.getByRole('button', { name: 'Put these on the board' }));
      await until(async () => standIn.asks().length === 1, 'she is asked');
      const [prompt = ''] = standIn.asks();
      assert.match(
        prompt,
        /The person asked you: Put these on the board: Legal handles 6 a week; Send back for detail 15% of the time; Half of the ideas that take “Pass on” at Assess the pilot go straight to Pilot approved, as “Low risk”\n/,
      );
      assert.match(prompt, /1\. Legal handles 6 a week \(Was 3 a week\)\. From the cards: lane-legal, legal-load\.\n/);
      assert.match(
        prompt,
        /2\. Send back for detail 15% of the time \(Was 35%\)\. From the cards: triage, detail, assessment, triage-sent-back\. Say how often on the wires from Triage the idea \(card triage\): “Send back for detail, 15%”, or in the card that says how often\.\n/,
      );
      assert.match(
        prompt,
        /3\. Half of the ideas .*\(Went on to Review its security\)\. From the cards: assessment, security, approved\. Draw it: a Flow wire from Assess the pilot \(card assessment\) to Pilot approved \(card approved\) with the words “Low risk, 42\.5%”; the wire for “Pass on” now says “Pass on, 42\.5%”\.\n/,
      );
      assert.match(prompt, /"connect": \[\{"a": "card id", "b": "card id", "kind": "flow"\}\]/);
    },
  );

  await c.check(
    'the board has what she changed, and the build made all three and has nothing missed to say',
    async () => {
      await eventually(
        () =>
          page.evaluate(() => {
            const b = window.__fenmyr.curBoard();
            return {
              legal: b.cards.flatMap(x => (x.id === 'legal-load' && x.type === 'note' ? [x.title ?? ''] : []))[0] ?? '',
              sent: b.wires.find(w => w.a === 'triage' && w.b === 'detail')?.label ?? '',
              low: b.wires.find(w => w.a === 'assessment' && w.b === 'approved')?.label ?? '',
            };
          }),
        { legal: 'Legal handles 6 a week', sent: 'Send back for detail, 15%', low: 'Low risk, 42.5%' },
        { label: 'the cards and wires she changed' },
      );
      await until(
        async () =>
          (await page.locator('#mcList .mc-msg').allInnerTexts()).some(t => t.includes('Built the three changes.')),
        'the build ends',
      );
      const block = async () =>
        page.evaluate(() => {
          const all = [...document.querySelectorAll('#mcList .mc-msg')].filter(m => m.querySelector('.m-summary li'));
          const m = all.at(-1);
          return {
            missed: [...(m?.querySelectorAll('.m-summary li') ?? [])]
              .map(li => li.textContent ?? '')
              .filter(x => x.includes('didn’t make')),
            again: [...(m?.querySelectorAll('.m-acts button') ?? [])]
              .map(b => b.textContent ?? '')
              .includes('Try again'),
          };
        });
      assert.deepStrictEqual(await block(), { missed: [], again: false });
      // the same check, run on what the stand-in wrote, says made for all three
      assert.deepStrictEqual(triesMade(readFlow(pilots), [LEGAL, SHARE, LOW], readFlow(JSON.parse(built))).missed, []);
    },
  );
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('PROCESS TRY VOLUME OK');
