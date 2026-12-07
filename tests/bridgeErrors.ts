// An operation that fails answers the page with a code and its words, and the page acts on the code. Real operations
// fail here, through the real bridge: a note that isn't in the vault (`missing`), a vault that isn't connected (a plain
// throw, so `failed`), an operation the host doesn't have, and Claude Code, through a stand-in, saying nobody is signed in.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch, ROOT } from './support/launch.ts';

const l = await launch({ claude: true });
const { page, data } = l;

// what the stand-in Claude Code prints, as the result of a call, while the test changes it between calls
const answer = path.join(data, 'answer.json');
fs.writeFileSync(
  path.join(data, '.local/bin/claude'),
  `#!${process.execPath}\nconst fs = require('node:fs');\nfs.readFileSync(0);\nconsole.log(fs.readFileSync(${JSON.stringify(answer)}, 'utf8'));\n`,
  { mode: 0o755 },
);
const says = (result: string) => fs.writeFileSync(answer, JSON.stringify({ type: 'result', is_error: true, result }));

const vault = path.join(data, 'vault');
fs.cpSync(path.join(ROOT, 'tests', 'sample-vault'), vault, { recursive: true });

// what the page is given when a call fails: what it can read of the error, and no more than the page itself reads
type Seen = { code: unknown; message: string; isError: boolean } | null;
const first = await page.evaluate(async vault => {
  const seen = (e: unknown): Seen => ({
    code: Reflect.get(Object(e), 'code'),
    message: e instanceof Error ? e.message : String(e),
    isError: e instanceof Error,
  });
  const v = await Fenmyr.vaultAdd(vault);
  const missing = await Fenmyr.vaultNote(v.id, 'Reading/Gone.md', ['']).then(() => null, seen);
  const plain = await Fenmyr.vaultNote('no-such-vault', 'Reading/Cloudberries.md', ['']).then(() => null, seen);
  // the host's own words for an operation it doesn't have, before the page turns them into an error
  const unknownOp = await new Promise(res => {
    const id = 999999,
      before = window.__fenmyrReply;
    window.__fenmyrReply = (i, ok, value) => {
      if (i !== id) return before?.(i, ok, value);
      window.__fenmyrReply = before;
      res({ ok, value });
    };
    window.fenmyrHost?.post({ id, op: 'nope', args: {} });
  });
  return { vault: v.id, missing, plain, unknownOp };
}, vault);

assert.deepStrictEqual(first.missing, {
  code: 'missing',
  message: 'That note is not in the vault.',
  isError: true,
});
assert.deepStrictEqual(first.plain, { code: 'failed', message: 'That vault is not connected.', isError: true });
assert.deepStrictEqual(first.unknownOp, { ok: false, value: { code: 'unknown-op', message: 'unknown op nope' } });

// Claude Code's words for being signed out become a code in the host, and any other failure is `failed`
const asked = () =>
  page.evaluate(async () => {
    const e = await Fenmyr.ask('hi', { cards: [], n: 0 }, false, { mobbin: false, higgs: false }).then(
      () => null,
      (e: unknown) => e,
    );
    return e instanceof Error ? { code: Reflect.get(e, 'code'), message: e.message } : null;
  });
says('Invalid API key · Please run /login');
assert.deepStrictEqual(await asked(), { code: 'signin', message: 'Invalid API key · Please run /login' });
says('Something went wrong on our side.');
assert.deepStrictEqual(await asked(), { code: 'failed', message: 'Something went wrong on our side.' });

// and the page acts on the code: a card whose note was deleted says so, where one that may not be read says blocked
const stateOfCard = () =>
  page.evaluate(async () => {
    const M = window.__fenmyr;
    await M.refreshVaultNotes();
    const c = M.board.cards.find(x => x.id === 'vn-1');
    return c?.type === 'vaultNote' ? { missing: !!c.missing, blocked: !!c.blocked, title: c.title } : null;
  });
await page.evaluate(id => {
  const M = window.__fenmyr;
  M.board.cards.push({
    id: 'vn-1',
    type: 'vaultNote',
    x: 0,
    y: 0,
    w: 240,
    h: 160,
    vault: id,
    path: 'Reading/Cloudberries.md',
  });
  M.board.vaultAccess = [{ vault: id, folders: [''], ai: false, write: false, writeTo: 'Myra' }];
}, first.vault);
assert.deepStrictEqual(
  await stateOfCard(),
  { missing: false, blocked: false, title: 'Cloudberries' },
  'the note reads',
);
fs.rmSync(path.join(vault, 'Reading', 'Cloudberries.md'));
const gone = await stateOfCard();
assert.deepStrictEqual(
  [gone?.missing, gone?.blocked],
  [true, false],
  'the card of a note that was deleted is missing, not blocked',
);

assert.deepStrictEqual(l.errors, []);
await l.close();
console.log('BRIDGE ERRORS OK');
