// Every bridge operation is called wrongly: with no arguments, with each argument made a value it isn't (a number, an
// object, a list, null, a very long string, "../x") and with arguments that aren't an object. The host must answer each
// one within a few seconds, with a value or a refusal that carries a code it knows, and must not crash, write a board,
// make anything outside its folders or reach npm. What names a board, a vault, a build or a place must be refused
// with `bad-args` when it isn't one, not run as a blank call (src/host/util.ts `need`), and a value of the wrong type
// is a refusal too, not a failure that has only words (tests/support/fuzzInputs.ts says which calls those are).
// What the host would do outside is stood in for (tests/support/fuzzWorld.ts).
//   node tests/bridgeFuzz.ts [operation ...]    only those operations
import fs from 'node:fs';
import path from 'node:path';
import { asCode, ERROR_CODES } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';
import { type Case, casesFor } from './support/fuzzInputs.ts';
import { LIMIT_MS, type Reply, startWorld } from './support/fuzzWorld.ts';
import { readLog } from './support/hostLogFile.ts';
import { readOps } from './support/opsContract.ts';
import { still } from './support/settled.ts';
import { fingerprint, listing } from './support/tree.ts';

// what the host writes to its log when it, or a window of it, goes wrong
const BROKEN = ['uncaught', 'unhandled-rejection', 'render-gone', 'child-gone', 'unresponsive'];
// An answer in the words of the language, not of the app: a handler that took a value for what it isn't.
const INTERNAL =
  /TypeError|RangeError|SyntaxError|is not a function|is not iterable|Cannot (read|set|convert|destructure)|of (undefined|null)\b|ERR_INVALID_ARG|Unexpected (token|end of JSON)|Received (type|an instance|undefined|null)/;
// names that are no operation, among them the ones every object has
const NO_SUCH = ['nope', '', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'LOAD'];
// fewer than these means the reader of the contract broke, not that the app lost operations
const FEWEST_OPS = 80;
const FEWEST_ARGS = 120;
// what the stand-ins and git leave beside the working folders when they are asked, and an app leaves in its own dot folders
const LEFT_BEHIND = /^(\.|seen$|.+\.(txt|log)$)/;

type Seen = Case & { reply: Reply };

const ops = readOps(),
  only = process.argv.slice(2);
if (!only.length && ops.size < FEWEST_OPS)
  throw new Error(`read ${ops.size} operations from the contract; it has more, so the reader broke`);
const argCount = [...ops.values()].reduce((n, info) => n + info.args.length, 0);
if (!only.length && argCount < FEWEST_ARGS)
  throw new Error(`read ${argCount} arguments from the contract; it has more, so the reader broke`);
for (const name of only) if (!ops.has(name)) throw new Error(`${name} is not a bridge operation`);

const world = await startWorld([...ops.keys()]);
const { page, data, ask } = world;
await still(page);
const boardsDir = world.folder('boards'),
  templatesDir = world.folder('templates');
const was = { boards: fingerprint(boardsDir), templates: fingerprint(templatesDir) },
  around = { data: listing(data), vault: listing(world.vaultDir) };

const lost =
  (op: string, label: string) =>
  (e: unknown): Reply => {
    world.fell(`${op} (${label}) took the page down: ${e instanceof Error ? e.message : String(e)}`);
    return { state: 'none', ms: 0 };
  };
const seen: Seen[] = [],
  noSuch: Seen[] = [];
const started = Date.now();
for (const [op, info] of ops) {
  if (only.length && !only.includes(op)) continue;
  for (const c of casesFor(op, info, world.values)) {
    seen.push({ ...c, reply: await ask(c.op, c.args).catch(lost(op, c.label)) });
    if (world.crashed()) break;
  }
  if (world.crashed()) break;
}
if (!only.length)
  for (const name of NO_SUCH) {
    const c: Case = { op: name, label: 'no such operation', args: {}, mustRefuse: false, wrongType: false };
    noSuch.push({ ...c, reply: await ask(name, {}).catch(lost(name, c.label)) });
  }
const seconds = (Date.now() - started) / 1000;

const where = (s: Seen) => `${s.op || '(no name)'} with ${s.label}`;
const words = (s: Seen) => (s.reply.state === 'refused' ? String(s.reply.message) : '');
const said = (s: Seen) =>
  s.reply.state === 'refused' ? `${String(s.reply.code)}: ${words(s).slice(0, 100)}` : s.reply.state;
const refusedWith = (s: Seen) => (s.reply.state === 'refused' ? s.reply.code : undefined);
const SHOWN = 30;
const lines = (found: Seen[], what: (s: Seen) => string) =>
  `\n  ${found
    .slice(0, SHOWN)
    .map(what)
    .join('\n  ')}${found.length > SHOWN ? `\n  and ${found.length - SHOWN} more` : ''}`;
const every = [...seen, ...noSuch];

const { check, done } = checks({ progress: true });
await check('every call is answered', () => {
  const none = every.filter(s => s.reply.state === 'none');
  if (none.length) throw new Error(`${none.length} calls got no answer in ${LIMIT_MS / 1000} s:${lines(none, where)}`);
});
await check('every refusal carries a code the page knows, and words', () => {
  const odd = every.filter(s => s.reply.state === 'refused' && !(asCode(s.reply.code) && words(s)));
  if (odd.length)
    throw new Error(
      `${odd.length} refusals without a code of ${ERROR_CODES.join(', ')} or without words:${lines(odd, s => `${where(s)} (${said(s)})`)}`,
    );
});
await check('a name that is no operation is unknown-op', () => {
  const wrong = noSuch.filter(s => refusedWith(s) !== 'unknown-op');
  if (wrong.length)
    throw new Error(`${wrong.length} names answered something else:${lines(wrong, s => `${where(s)} was ${said(s)}`)}`);
});
await check('what is not a name, a path or a list is refused with bad-args', () => {
  const run = seen.filter(s => s.mustRefuse && refusedWith(s) !== 'bad-args');
  if (run.length) throw new Error(`${run.length} calls to refuse:${lines(run, s => `${where(s)} was ${said(s)}`)}`);
});
await check('a malformed call is not an error of the language', () => {
  const bad = seen.filter(s => refusedWith(s) === 'failed' && INTERNAL.test(words(s)));
  if (bad.length)
    throw new Error(`${bad.length} answers in the words of an error:${lines(bad, s => `${where(s)} (${said(s)})`)}`);
});
await check('the wrong type of an argument is not a failed call', () => {
  const failed = seen.filter(s => s.wrongType && !s.mustRefuse && refusedWith(s) === 'failed');
  if (failed.length)
    throw new Error(
      `${failed.length} calls with the wrong type answered failed, not bad-args:${lines(failed, s => `${where(s)} (${said(s)})`)}`,
    );
});
await check('the page and the host stay up', async () => {
  const fell = world.crashed();
  if (fell) throw new Error(fell);
  const broken = readLog(data).filter(line => BROKEN.includes(String(line.kind)));
  if (broken.length) throw new Error(`the host log says ${JSON.stringify(broken.slice(0, 3))}`);
  if (world.errors.length) throw new Error(`the page reported ${JSON.stringify(world.errors.slice(0, 3))}`);
  const boards = await ask('list', {}, true);
  if (boards.state !== 'ok' || !Array.isArray(boards.value) || !boards.value.length)
    throw new Error(`list answered ${JSON.stringify(boards).slice(0, 200)}`);
});
await check('no board or template was written, moved or removed', () => {
  const now = { boards: fingerprint(boardsDir), templates: fingerprint(templatesDir) };
  if (now.boards !== was.boards) throw new Error(`the boards folder changed:\n${was.boards}\n--\n${now.boards}`);
  if (now.templates !== was.templates)
    throw new Error(`the templates folder changed:\n${was.templates}\n--\n${now.templates}`);
});
await check('nothing was made beside the folders a call works in', () => {
  const added = (name: string, now: string[], then: string[]) =>
    now.filter(f => !then.includes(f) && !LEFT_BEHIND.test(f)).map(f => `${name}/${f}`);
  const found = [
    ...added('data', listing(data), around.data),
    ...added('vault', listing(world.vaultDir), around.vault),
  ];
  if (found.length) throw new Error(`new: ${found.join(', ')}`);
});
await check('nothing reached npm', () => {
  const log = path.join(data, 'npm.log');
  if (fs.existsSync(log)) throw new Error(`npm was run: ${fs.readFileSync(log, 'utf8')}`);
});

const tally = new Map<string, number>();
for (const s of every) {
  const key = s.reply.state === 'refused' ? String(s.reply.code) : s.reply.state;
  tally.set(key, (tally.get(key) ?? 0) + 1);
}
const slowest = [...every].sort((a, b) => b.reply.ms - a.reply.ms).slice(0, 3);
console.log(
  `${every.length} posts over ${new Set(seen.map(s => s.op)).size} operations in ${seconds.toFixed(1)} s ` +
    `(${[...tally].map(([k, n]) => `${n} ${k}`).join(', ')}). ` +
    `Asked of the stand-ins: ${await world.asked()}. ` +
    `Slowest: ${slowest.map(s => `${where(s)} ${Math.round(s.reply.ms)} ms`).join('; ')}`,
);
await world.close();
done();
console.log('BRIDGE FUZZ OK');
