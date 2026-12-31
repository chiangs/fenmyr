// The jobs only Claude can do, with a local model chosen, in the real app beside a stand-in Claude Code and a stand-in
// Ollama: a build, Explain the code and pictures drawn for empty spots each say the model can't, leave no trace of
// having begun, and run once on Claude when its button is pressed.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { replyBoard } from './fixtures/boards.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch, settle } from './support/launch.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const LOCAL = { provider: 'ollama', id: 'small:4b' };
const NOT_LOCAL = 'I can’t do that on small:4b. It needs Claude.';
const EXPLAIN = 'Explain the code';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="teal"/></svg>';

const server = await ollamaStandIn();
server.models([{ tag: 'small:4b', window: 32_000 }]);
const { work, repo } = freshRepo('fenmyr-local-claude-only-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]);
fs.mkdirSync(path.join(repo, 'prototypes'));
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'x\n');

const spot = { id: 'spot', type: 'box', x: 0, y: 0, w: 200, h: 150, img: 'a teal square' };
const l = await launch({
  boards: [replyBoard('one', 'One'), { id: 'spots', name: 'Spots', cards: [spot], wires: [], tray: [] }],
  open: 'one',
  claude: true,
  ollama: server.address,
  settings: { chatKeep: 'board', myraModel: LOCAL },
});
const { page } = l;
const claude = buildStandIn(l);
const lines = page.locator('#mcList .mc-msg');
const offers = page.locator('#mcList').getByRole('button', { name: 'Run on Claude' });
const texts = () => lines.evaluateAll(all => all.map(m => m.firstChild?.textContent ?? ''));
const saved = () =>
  page.evaluate(() => {
    const raw: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}');
    return typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'myraModel') : null;
  });
// every run of the stand-in: questions (pictures are asked as one), builds and runs that only read
const runs = () => ({ asks: claude.asks().length, builds: claude.builds().length, explains: claude.explains().length });
const offered = async () => {
  await page.locator('#mcList .mc-msg.myra', { hasText: NOT_LOCAL }).last().waitFor();
  await offers.last().waitFor();
  await quiet(page);
  assert.strictEqual(await lines.last().evaluate(m => m.firstChild?.textContent), NOT_LOCAL);
};

const c = checks();
try {
  await openPrototype(page, repo);
  git('add', '-A');
  git('commit', '-qm', 'start');
  await settle(page);

  await c.check('a build says the model can’t, and leaves no trace of having begun', async () => {
    await page.evaluate(() =>
      window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'A first page.' } }, 'A first page.'),
    );
    await offered();
    assert.deepStrictEqual(runs(), { asks: 0, builds: 0, explains: 0 });
    assert.strictEqual(await page.locator('#mcList .m-summary.build').count(), 0, 'no build block');
    assert.deepStrictEqual(await texts(), ['Writing it now.', NOT_LOCAL]);
  });

  await c.check('the press builds once on Claude, and the choice stays local', async () => {
    claude.next({
      files: { 'src/App.tsx': 'export function App() { return <h1>One</h1>; }\n' },
      reply: 'Done: first.',
    });
    await offers.last().click();
    await page.locator('#mcList .mc-msg.myra', { hasText: 'Done: first.' }).waitFor();
    await quiet(page);
    assert.deepStrictEqual(runs(), { asks: 0, builds: 1, explains: 0 });
    assert.match(claude.builds()[0] ?? '', /A first page\./);
    assert.deepStrictEqual(await saved(), LOCAL);
  });

  const explain = page
    .locator('#mcList .mc-msg.myra', { hasText: 'Done: first.' })
    .getByRole('button', { name: EXPLAIN });
  await c.check('Explain the code says the model can’t, adds no line of the person’s and stays', async () => {
    await explain.click();
    await offered();
    assert.deepStrictEqual(runs(), { asks: 0, builds: 1, explains: 0 });
    assert.strictEqual(await page.locator('#mcList .mc-msg.me', { hasText: EXPLAIN }).count(), 0);
    assert.strictEqual(await explain.isVisible(), true, 'the button stays under its line');
  });

  await c.check('the press explains once on Claude, and the choice stays local', async () => {
    claude.explain({ reply: 'It shows One.' });
    await offers.last().click();
    await page.locator('#mcList .mc-msg.myra', { hasText: 'It shows One.' }).waitFor();
    await quiet(page);
    assert.deepStrictEqual(runs(), { asks: 0, builds: 1, explains: 1 });
    assert.strictEqual(await page.locator('#mcList .mc-msg.me', { hasText: EXPLAIN }).count(), 1);
    assert.deepStrictEqual(await saved(), LOCAL);
  });

  // the chat is closed on this board, so what she says is in her bubble and in the list behind it
  const offer = page.locator('#mActs').getByRole('button', { name: 'Run on Claude' });
  await c.check('drawing pictures says the model can’t, with no “Drawing” line', async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('spots'));
    await still(page);
    if (await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat')))
      await page.click('#mcClose');
    await page.evaluate(() => window.__fenmyr.selectOnly(['spot']));
    // pressed without the pointer: Myra's chat window can lie over that part of the bar
    await page.locator('#selbar [data-fill]').evaluate(b => b instanceof HTMLElement && b.click());
    await page.getByText('Draw simple illustrations (free)').click();
    await offer.waitFor();
    await quiet(page);
    assert.strictEqual(await page.locator('#mSay').textContent(), NOT_LOCAL);
    assert.deepStrictEqual(runs(), { asks: 0, builds: 1, explains: 1 });
    assert.doesNotMatch(await page.evaluate(() => document.getElementById('myra')?.textContent ?? ''), /Drawing /);
  });

  await c.check('the press draws once on Claude, and the choice stays local', async () => {
    claude.answer({ images: [{ id: 'spot', svg: SVG }] });
    await offer.click();
    await eventually(
      () =>
        page.evaluate(() => {
          const k = window.__fenmyr.curBoard().cards.find(k => k.id === 'spot');
          return k?.type === 'box' && !!k.src;
        }),
      true,
      { label: 'the picture in its spot' },
    );
    await quiet(page);
    assert.deepStrictEqual(runs(), { asks: 1, builds: 1, explains: 1 });
    assert.match(claude.asks()[0] ?? '', /a teal square/);
    assert.deepStrictEqual(await saved(), LOCAL);
  });

  await c.check('the local server was asked for no chat', async () => {
    assert.deepStrictEqual(
      server.sent().filter(r => r.path === '/api/chat'),
      [],
    );
  });
} finally {
  await l.close();
  await server.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('LOCAL CLAUDE ONLY OK');
