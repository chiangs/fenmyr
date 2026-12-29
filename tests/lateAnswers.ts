// A reload keeps the window, so the host's answers to the page before it still arrive. The page matches an answer to its
// call by number, so a number two pages share hands one page's answer to a call of the other: the library read got what
// another call had asked for, and the page raised "map is not a function" or never opened. The answers are held here
// while the page is loaded twice, then all given at once, the older page's first.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { eventuallyFind } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const l = await launch({
  boards: [{ id: 'here', name: 'Here', cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'Hi' }] }],
  open: 'here',
});
const { app, page } = l;
const c = checks();

/** Holds the host's answers to the page until `release()`, and keeps the number of the call each is for. */
const hold = () =>
  app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0]?.webContents;
    if (!wc) throw new Error('no window');
    const send = wc.send.bind(wc),
      held: { id: number; go: () => void }[] = [];
    wc.send = (channel, ...args) => {
      if (channel === 'fenmyr-reply') held.push({ id: Number(args[0]), go: () => send(channel, ...args) });
      else send(channel, ...args);
    };
    Reflect.set(globalThis, '__held', () => held.map(h => h.id));
    Reflect.set(globalThis, '__release', () => {
      wc.send = send;
      for (const h of held) h.go();
    });
  });
const heldFor = (): Promise<number[]> => app.evaluate(() => Reflect.get(globalThis, '__held')());
const release = () => app.evaluate(() => Reflect.get(globalThis, '__release')());

try {
  await c.check('a page never takes the answer to a call of the page before it', async () => {
    await hold();
    await page.reload();
    const before = await eventuallyFind(heldFor, ids => (ids.length ? ids : undefined), { label: 'its first answers' });
    await page.reload();
    const both = await eventuallyFind(heldFor, ids => (ids.length > before.length ? ids : undefined), {
      label: 'the next page’s first answers',
    });
    assert.strictEqual(new Set(both).size, both.length, `no two calls share a number: ${both.join(', ')}`);
    await release();
    await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'here');
    await quiet(page, { motion: false });
    assert.deepStrictEqual(l.errors, []);
  });
} finally {
  await l.close();
}
c.done();
