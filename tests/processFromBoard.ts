// From a rough process on an ordinary board to a process prototype. Notes in sections, joined by arrowed wires, are
// picked and offered Prototype this, and the New prototype dialog opens with A process chosen, which can still be
// switched. Picking the sections brings the notes inside them and the wires between everything brought, as copies with
// new ids and the same places, and leaves the board as it was; wired notes with no arrow or section, and wired screens,
// are not offered a process. Copy and paste of a section still copies only the section. Myra's offer of a process says
// it will be one, and Start and build makes a process prototype with the same cards, whatever stack or device she names.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Card } from '../src/shared/model.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { quiet, still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const { work, repo } = freshRepo('fenmyr-process-board-');
const c = checks();

const at = (
  id: string,
  type: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Record<string, unknown> = {},
) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
const note = (id: string, x: number, y: number, text: string) => at(id, 'note', x, y, 180, 76, { text });
const STEPS = {
  n1: 'Sponsor asks for SC clearance',
  n2: 'Contractor checks eligibility',
  n3: 'Candidate fills in the questionnaire',
  n4: 'Adjudicator decides',
};
// two lanes of two steps, a note outside both, and arrowed wires between the steps in order
const rough = {
  id: 'rough',
  name: 'Clearance sketch',
  folder: 'fa',
  cards: [
    at('sa', 'section', 0, 0, 420, 260, { text: 'Sponsor' }),
    at('sb', 'section', 520, 0, 420, 260, { text: 'Contractor' }),
    note('n1', 20, 90, STEPS.n1),
    note('n2', 220, 90, STEPS.n2),
    note('n3', 540, 90, STEPS.n3),
    note('n4', 740, 90, STEPS.n4),
    note('loose', 0, 400, 'Who tells the sponsor?'),
  ],
  wires: [
    { id: 'w1', a: 'n1', b: 'n2', arrow: true },
    { id: 'w2', a: 'n2', b: 'n3', arrow: true, label: 'done' },
    { id: 'w3', a: 'n3', b: 'n4', arrow: true },
    { id: 'w4', a: 'loose', b: 'n1', arrow: true },
  ],
  tray: [],
};
// the cases that are not a process: notes joined by a plain wire, and screens joined by an arrow
const others = {
  id: 'others',
  name: 'Others',
  folder: 'fa',
  cards: [
    note('p1', 0, 0, 'One'),
    note('p2', 260, 0, 'Two'),
    at('s1', 'screen', 0, 200, 393, 852, { device: 'iPhone', radius: 44, text: 'Home' }),
    at('s2', 'screen', 433, 200, 393, 852, { device: 'iPhone', radius: 44, text: 'Basket' }),
  ],
  wires: [
    { id: 'pw', a: 'p1', b: 'p2' },
    { id: 'sw', a: 's1', b: 's2', arrow: true },
  ],
  tray: [],
};

// a project with a repo, a prototyping folder and a folder for the plain boards
const data = path.join(work, 'data');
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(
  path.join(data, 'fenmyr', 'folders.json'),
  JSON.stringify({
    projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
    folders: [
      { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
      { id: 'fa', name: 'Planning', project: 'p1', open: true },
    ],
    order: {},
  }),
);
const l = await launch({ claude: true, data, boards: [rough, others], open: 'rough' });
const standIn = buildStandIn(l);
const { page } = l;
const { openChat } = templateChat(page);

const select = async (ids: string[]) => {
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  await quiet(page, { motion: false });
};
const goTo = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await quiet(page, { motion: false });
};
const button = () =>
  page.evaluate(() => {
    const b = document.querySelector('[data-sb="prototype"]');
    return b ? (b.getAttribute('data-tip') ?? '') : null;
  });
// the bar stands aside while the wireframe pieces are out, so its button is pressed from the page
const prototypeThis = async () => {
  await page.waitForSelector('[data-sb="prototype"]', { state: 'attached' });
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-sb="prototype"]')?.click());
  await page.waitForSelector('#npWhat button.on');
};
const nowOpen = () => page.evaluate(() => window.__fenmyr.curBoard());

// The cards and wires a prototype board holds besides Myra's welcome notes, read through the words of the rough board's
// steps and sections, so a copy is found by what it says.
async function brought() {
  const b = await nowOpen();
  const words = new Set<string>([...Object.values(STEPS), 'Sponsor', 'Contractor']);
  const said = (card: Card) => (card.type === 'note' ? card.body : card.type === 'section' ? card.name : undefined);
  const cards = b.cards.filter(card => words.has(said(card) ?? ''));
  return { b, cards, said, wires: b.wires };
}
const idOf = (cards: Card[], said: (c: Card) => string | undefined, words: string) =>
  cards.find(card => said(card) === words);

// what the prototype Prototype this and the offer make has to hold, and that it holds it as copies
async function holdsTheProcess(label: string) {
  const { cards, said, wires } = await brought();
  const originals = new Set(['sa', 'sb', 'n1', 'n2', 'n3', 'n4', 'loose', 'w1', 'w2', 'w3', 'w4']);
  assert.deepStrictEqual(
    cards.map(card => said(card)).sort(),
    ['Contractor', 'Sponsor', ...Object.values(STEPS)].sort(),
    `${label}: both sections and all four steps came`,
  );
  assert.ok(
    cards.every(card => !originals.has(card.id)),
    `${label}: as copies, with ids of their own`,
  );
  const b = await nowOpen();
  assert.ok(
    !b.cards.some(card => card.type === 'note' && card.body === 'Who tells the sponsor?'),
    `${label}: the note outside both sections was not brought`,
  );
  const named = (id: string) => {
    const card = cards.find(x => x.id === id);
    return card ? said(card) : undefined;
  };
  assert.deepStrictEqual(
    wires
      .map(w => [named(w.a), named(w.b), w.arrow ?? false, w.label ?? ''])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    [
      [STEPS.n1, STEPS.n2, true, ''],
      [STEPS.n2, STEPS.n3, true, 'done'],
      [STEPS.n3, STEPS.n4, true, ''],
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    `${label}: the three wires between the steps came, with their arrows and words, and the one from outside did not`,
  );
  assert.ok(
    wires.every(w => !originals.has(w.id)),
    `${label}: the wires are copies too`,
  );
  // the same places, relative to each other, so a note that was in a lane is still in it
  const first = idOf(cards, said, STEPS.n1);
  assert.ok(first, `${label}: the first step is there`);
  const move = { x: first.x - 20, y: first.y - 90 };
  const was: Record<string, [number, number]> = {
    Sponsor: [0, 0],
    Contractor: [520, 0],
    [STEPS.n1]: [20, 90],
    [STEPS.n2]: [220, 90],
    [STEPS.n3]: [540, 90],
    [STEPS.n4]: [740, 90],
  };
  for (const card of cards) {
    const [x, y] = was[said(card) ?? ''] ?? [NaN, NaN];
    assert.deepStrictEqual([card.x - move.x, card.y - move.y], [x, y], `${label}: “${said(card)}” kept its place`);
  }
  const sectionOf = (words: string) => cards.find(card => card.type === 'section' && card.name === words);
  const lanes: [string, string[]][] = [
    ['Sponsor', [STEPS.n1, STEPS.n2]],
    ['Contractor', [STEPS.n3, STEPS.n4]],
  ];
  for (const [lane, steps] of lanes) {
    const section = sectionOf(lane);
    assert.ok(section, `${label}: the ${lane} section is there`);
    for (const words of steps) {
      const step = idOf(cards, said, words);
      assert.ok(step && sitsIn(section, step), `${label}: “${words}” still sits in the ${lane} section`);
    }
  }
}

try {
  await c.check('wired notes in sections offer Prototype this, and the dialog opens as a process', async () => {
    await select(['sa', 'sb']);
    assert.match((await button()) ?? '', /process/, 'the button is there, and says what it makes');
    await prototypeThis();
    assert.strictEqual(await chosenIn(page, '#npWhat'), 'process');
    assert.ok(!(await page.locator('#npCode').isVisible()), 'with no Code row');
    assert.match((await page.locator('#npNote').textContent()) ?? '', /^A process: people, steps/);
    assert.strictEqual(await page.locator('#npName').getAttribute('placeholder'), 'Expense approval');
    await pillsIn(page, '.tdlg', 'the dialog opened as a process');
  });

  await c.check('the person can still switch it to screens, and back', async () => {
    await page.click('#npWhat [data-v="screens"]');
    assert.strictEqual(await chosenIn(page, '#npWhat'), 'screens');
    assert.ok(await page.locator('#npCode').isVisible(), 'the Code row comes back');
    assert.match((await page.locator('#npNote').textContent()) ?? '', /^React suits screens/);
    await page.click('#npWhat [data-v="process"]');
    assert.strictEqual(await chosenIn(page, '#npWhat'), 'process');
  });

  await c.check('Create makes a process prototype holding every note and wire, as copies', async () => {
    await page.fill('#npName', 'Clearance');
    await page.click('#npOk');
    await page.waitForFunction(() => window.__fenmyr.curBoard().kind === 'prototype');
    await quiet(page, { motion: false });
    const b = await nowOpen();
    assert.ok(b.kind === 'prototype');
    assert.strictEqual(b.proto.kind, 'process');
    await holdsTheProcess('from Prototype this');
    const { cards } = await brought();
    assert.deepStrictEqual(
      (await page.evaluate(() => window.__fenmyr.sel)).sort(),
      cards.map(card => card.id).sort(),
      'and the cards brought are selected',
    );
  });

  await c.check('the board it came from is as it was', async () => {
    await goTo('rough');
    const b = await nowOpen();
    assert.deepStrictEqual(
      b.cards.map(card => card.id),
      rough.cards.map(card => card.id),
    );
    assert.deepStrictEqual(
      b.wires.map(w => w.id),
      rough.wires.map(w => w.id),
    );
  });

  await c.check('a section copied and pasted is the section alone', async () => {
    await goTo('others');
    const before = (await nowOpen()).cards.length;
    await goTo('rough');
    await select(['sa']);
    await page.keyboard.press('Control+c');
    await goTo('others');
    await page.keyboard.press('Control+v');
    await quiet(page, { motion: false });
    const after = (await nowOpen()).cards;
    assert.strictEqual(after.length, before + 1, 'one card more');
    assert.strictEqual(after.at(-1)?.type, 'section', 'the section');
    assert.ok(!after.some(card => card.type === 'note' && Object.values(STEPS).includes(card.body ?? '')), 'no notes');
    assert.strictEqual((await nowOpen()).wires.length, others.wires.length, 'and no wires');
  });

  await c.check('wired notes with no arrow and no section are not offered a process', async () => {
    await goTo('others');
    await select(['p1', 'p2']);
    await still(page);
    assert.strictEqual(await button(), null, 'no Prototype this');
    await select(['p1']);
    await still(page);
    assert.strictEqual(await button(), null, 'nor for one note');
  });

  await c.check('wired screens are still screens', async () => {
    await select(['s1', 's2']);
    assert.match((await button()) ?? '', /clickable prototype from these screens/);
    await prototypeThis();
    assert.strictEqual(await chosenIn(page, '#npWhat'), 'screens', 'the dialog starts as screens');
    assert.ok(await page.locator('#npCode').isVisible(), 'with its Code row');
    await page.click('#npNo');
  });

  await c.check('Myra offers a process, and says it is one', async () => {
    await goTo('rough');
    await select(['sa', 'sb']);
    await page.evaluate(r => window.__fenmyr.applyMyra(r, 'Can we try this process?'), {
      say: 'I’d make these a process prototype.',
      offerPrototype: {
        name: 'Clearance flow',
        kind: 'process',
        stack: 'html',
        device: 'phone',
        purpose: 'Try the clearance process',
        from: ['sa', 'sb'],
        build: 'Make the clearance process runnable',
      },
    });
    await openChat();
    const card = await page.evaluate(() => {
      const m = [...document.querySelectorAll('#mcList .mc-msg.myra')].findLast(x =>
        x.querySelector('.m-summary.offer'),
      );
      return {
        head: m?.querySelector('.m-summary.offer b')?.textContent ?? null,
        lines: [...(m?.querySelectorAll('.m-summary.offer li') ?? [])].map(li => li.textContent ?? ''),
        buttons: [...(m?.querySelectorAll('.m-acts button') ?? [])].map(b => b.textContent ?? ''),
      };
    });
    assert.deepStrictEqual(card, {
      head: 'New prototype board: Clearance flow',
      lines: [
        'Made from 6 cards: “Sponsor”, “Contractor” and 4 more cards',
        'A process, run by Fenmyr',
        'Code goes in acme/prototypes/clearance-flow',
      ],
      buttons: ['Start and build', 'Not now'],
    });
  });

  await c.check('Start and build makes a process prototype from the same cards and starts its build', async () => {
    // the builder writes a process into the blank flow the kit starts with: a build that leaves it blank fails
    standIn.next({ files: { 'src/flow.json': fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8') } });
    await page.locator('#mcList .m-acts button', { hasText: 'Start and build' }).last().click();
    await page.waitForFunction(() => window.__fenmyr.curBoard().kind === 'prototype');
    await quiet(page, { motion: false });
    const b = await nowOpen();
    assert.ok(b.kind === 'prototype');
    assert.deepStrictEqual(
      [b.proto.dir, b.proto.stack, b.proto.kind, b.proto.device, b.proto.purpose],
      ['prototypes/clearance-flow', 'react', 'process', 'desktop', 'Try the clearance process'],
      'a process is React on the desktop, whatever stack and device she named',
    );
    await holdsTheProcess('from the offer');
    await page.waitForFunction(() => document.querySelector('#mcList')?.textContent?.includes('I built it.'));
    const [build] = standIn.builds();
    assert.ok(build?.includes('Make the clearance process runnable'), 'the build is asked for what she offered');
    assert.ok(build?.includes(STEPS.n3), 'with the notes in it');
    assert.ok(fs.existsSync(path.join(repo, 'prototypes/clearance-flow/src/engine/parse.ts')), 'in the process kit');
  });

  assert.deepStrictEqual(l.errors, []);
  c.done();
  console.log('PROCESS FROM BOARD OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
