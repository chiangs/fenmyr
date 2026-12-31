// The host's log in plain Node, with no window: the file it writes, its cap and its one older file, a folder it can't
// write, and what a call, a page error and a thrown error leave in it, and what they never leave.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileName, opFields, pageFields, scrub, thrownFields, trimStack } from '../src/host/callLog.ts';
import { createLog } from '../src/host/log.ts';
import { withoutHome } from '../src/shared/diagnosticsText.ts';
import { ERROR_CODES, HostError } from '../src/shared/hostError.ts';
import { errorLimit } from '../src/web/app/errorLimit.ts';
import { checks } from './support/checks.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-log-'));
const fresh = (name: string) => path.join(root, name);
const lines = (file: string): Record<string, unknown>[] =>
  fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(l => JSON.parse(l));
const c = checks();

await c.check('a line is one object with its time and kind first, then its fields', () => {
  const dir = fresh('logs');
  const write = createLog(dir);
  write('op', { op: 'load', ms: 4 });
  write('quit');
  const written = lines(path.join(dir, 'fenmyr.log'));
  assert.strictEqual(written.length, 2, 'each call is a line');
  assert.deepStrictEqual(Object.keys(written[0] ?? {}), ['t', 'kind', 'op', 'ms']);
  assert.match(String(written[0]?.t), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.deepStrictEqual({ ...written[0], t: 0 }, { t: 0, kind: 'op', op: 'load', ms: 4 });
  assert.deepStrictEqual(Object.keys(written[1] ?? {}), ['t', 'kind']);
});

await c.check('at the cap the file turns over to one older file, and at most two files ever exist', () => {
  const capDir = fresh('capped');
  const capped = createLog(capDir, 1000);
  for (let i = 0; i < 200; i++) capped('op', { op: 'load', ms: i });
  const names = fs.readdirSync(capDir).sort();
  assert.deepStrictEqual(names, ['fenmyr.log', 'fenmyr.log.1'], 'one file and one older file');
  for (const n of names) assert(fs.statSync(path.join(capDir, n)).size <= 1000, `${n} stays within the cap`);
  const newest = lines(path.join(capDir, 'fenmyr.log')),
    older = lines(path.join(capDir, 'fenmyr.log.1'));
  assert.strictEqual(newest.at(-1)?.ms, 199, 'the last line is in the current file');
  assert(Number(older.at(-1)?.ms) < Number(newest[0]?.ms), 'the older file holds the lines before it');
  assert.strictEqual(Number(newest[0]?.ms), Number(older.at(-1)?.ms) + 1, 'no line is lost at the turn');
});

await c.check('the size of a file left by an earlier run counts', () => {
  const keptDir = fresh('kept');
  fs.mkdirSync(keptDir);
  fs.writeFileSync(path.join(keptDir, 'fenmyr.log'), `${'x'.repeat(980)}\n`);
  createLog(keptDir, 1000)('op', { op: 'save', ms: 1 });
  assert.strictEqual(fs.readFileSync(path.join(keptDir, 'fenmyr.log.1'), 'utf8').length, 981);
  assert.strictEqual(lines(path.join(keptDir, 'fenmyr.log')).length, 1);
});

await c.check('a line that is far too long is cut to a note, not written whole', () => {
  const longDir = fresh('long');
  createLog(longDir)('op', { op: 'save', message: 'y'.repeat(20000) });
  const [cut] = lines(path.join(longDir, 'fenmyr.log'));
  assert(cut && 'cut' in cut && !('message' in cut), 'an oversize line is replaced by a note of its length');
});

await c.check('a folder that can’t be made, or was deleted while the app ran, never throws', () => {
  const blocker = fresh('not-a-folder');
  fs.writeFileSync(blocker, 'a file');
  assert.doesNotThrow(() => createLog(path.join(blocker, 'logs'))('op', { op: 'save' }), 'a folder under a file');
  const gone = createLog(fresh('deleted'));
  gone('op', { op: 'a' });
  fs.rmSync(fresh('deleted'), { recursive: true });
  assert.doesNotThrow(() => gone('op', { op: 'b' }));
  assert.deepStrictEqual(
    lines(path.join(fresh('deleted'), 'fenmyr.log')).map(l => l.op),
    ['b'],
    'the folder is made again',
  );
});

await c.check('a quiet call is a line only when it fails or is slow, any other call always', () => {
  assert.strictEqual(opFields('save', 4), null, 'a quiet op that worked');
  assert.strictEqual(opFields('log', 1999), null, 'the page-error op is quiet too');
  assert.deepStrictEqual(opFields('save', 2500), { op: 'save', ms: 2500 }, 'a quiet op that was slow');
  assert.deepStrictEqual(opFields('caelestia', 3.4), { op: 'caelestia', ms: 3 }, 'a call with no failure');
  assert.deepStrictEqual(
    opFields('load', 9, { err: new HostError('missing', 'That note is not in the vault.') }),
    { op: 'load', ms: 9, code: 'missing', message: 'That note is not in the vault.' },
    'a quiet op that failed',
  );
  assert.deepStrictEqual(
    opFields('nope', 0, { err: new HostError('unknown-op', 'unknown op nope') }),
    { op: 'nope', ms: 0, code: 'unknown-op' },
    'an op the host does not have is named, with no words',
  );
});

await c.check('the words of an error are logged only for a code whose words are the app’s own', () => {
  const secret = 'my private diary.txt says something';
  const withWords = ERROR_CODES.filter(
    code => 'message' in (opFields('x', 0, { err: new HostError(code, secret) }) ?? {}),
  );
  assert.deepStrictEqual(
    withWords,
    ['missing', 'bad-args', 'timeout', 'no-claude', 'not-local', 'refused'],
    'which codes keep their words',
  );
});

await c.check('an error from Node is logged by its class, code and place, and not its words', () => {
  const node = Object.assign(new Error(`ENOENT: no such file or directory, open '/home/me/Notes/diary.md'`), {
    code: 'ENOENT',
  });
  const failed = opFields('vaultScan', 12, { err: node });
  assert.deepStrictEqual(Object.keys(failed ?? {}), ['op', 'ms', 'code', 'error', 'errno', 'at']);
  assert.strictEqual(failed?.code, 'failed');
  assert.strictEqual(failed?.errno, 'ENOENT');
  assert.match(
    String(failed?.at),
    /hostLog\.ts:\d+:\d+$/,
    'the first frame that is not the runtime, as a file name and line',
  );
  assert(!JSON.stringify(failed).includes('diary'), 'the words of a failed call stay out of the log');
});

await c.check('the words of an error are cleaned', () => {
  assert.strictEqual(
    scrub('Unexpected token \'h\', "hello my private note" is not valid JSON'),
    'Unexpected token \'h\', "…" is not valid JSON',
  );
  assert.strictEqual(
    scrub('Unexpected token \'a\', ..."a long text"... is not valid JSON'),
    'Unexpected token \'a\', "…" is not valid JSON',
  );
  assert.strictEqual(scrub(`cannot open ${os.homedir()}/Notes/a.md`), 'cannot open ~/Notes/a.md');
  assert.strictEqual(scrub('two\n  lines\there'), 'two lines here');
  assert.strictEqual(scrub('z'.repeat(1000)).length, 300);
  assert.strictEqual(fileName('file:///home/me/fenmyr/web/dist/app.js?v=3#x'), 'app.js');
});

await c.check('a stack keeps its frames, and none of the folders or the message above them', () => {
  const stack = trimStack(new Error('secret words').stack ?? '');
  assert(stack.split(' | ').length <= 6 && /hostLog\.ts:\d+:\d+/.test(stack), stack);
  assert(!stack.includes('/') && !stack.includes('secret'), 'no folder and no message');
});

await c.check('on Windows the home folder is ~ however it is written', () => {
  const home = 'C:\\Users\\Ada';
  const written = [
    'C:\\Users\\Ada\\Notes\\a.md',
    'C:/Users/Ada/Notes/a.md',
    'c:\\users\\ADA\\Notes\\a.md',
    'C:\\Users/Ada\\Notes/a.md',
    'C:\\\\Users\\\\Ada\\\\Notes\\\\a.md',
    'C:\\Users\\ADASMI~1\\Notes\\a.md',
    'C%3A%5CUsers%5CAda%5CNotes%5Ca.md',
  ];
  for (const at of written) {
    const out = withoutHome(`cannot open '${at}'`, home);
    assert(out.startsWith("cannot open '~") && !/ada/i.test(out), `${at} became ${out}`);
  }
  assert.strictEqual(withoutHome('file:///C:/Users/Ada/web/app.js', home), 'file:///~/web/app.js');
  assert.strictEqual(withoutHome('file:///c:/users/ada', home), 'file:///~');
  assert.strictEqual(withoutHome('in C:\\Users\\Ada, then C:\\Users\\Ada.', home), 'in ~, then ~.');
  assert.strictEqual(withoutHome('C:\\Users\\Ada is full', home), '~ is full');
  assert.strictEqual(withoutHome('C:\\Users\\Ada\\x', 'C:/Users/Ada/'), '~\\x', 'whichever way the home is given');
});

await c.check('a Windows user name with a space, an accent or a sign in it goes too', () => {
  assert.strictEqual(withoutHome('file:///C:/Users/Ada%20Smith/a.js', 'C:\\Users\\Ada Smith'), 'file:///~/a.js');
  assert.strictEqual(withoutHome('C:\\Users\\ada smith\\a.js', 'C:\\Users\\Ada Smith'), '~\\a.js');
  for (const at of ['file:///C:/Users/Zo%C3%AB/a.js', 'file:///c:/users/ZO%c3%8b/a.js', 'file:///C:/Users/ZOË/a.js'])
    assert.strictEqual(withoutHome(at, 'C:\\Users\\Zoë'), 'file:///~/a.js', at);
  const both = 'C:\\Users\\a.b(1)\\x C:\\Users\\aXb(1)\\x';
  assert.strictEqual(withoutHome(both, 'C:\\Users\\a.b(1)'), '~\\x C:\\Users\\aXb(1)\\x', 'a dot is only a dot');
  assert.strictEqual(withoutHome('\\\\files\\home\\ada\\x', '\\\\Files\\home\\Ada'), '~\\x', 'a home on a server');
});

await c.check('a short name goes whatever is in it, and so does the way Git writes a drive', () => {
  const liam = "C:\\Users\\Liam O'Brien";
  assert.strictEqual(withoutHome("C:\\Users\\LIAMO'~1\\AppData\\x", liam), '~\\AppData\\x');
  assert.strictEqual(withoutHome("file:///C:/Users/LIAMO'%7E1/x", liam), 'file:///~/x');
  assert.strictEqual(withoutHome('file:///C:/Users/M%C3%9CLLER%7E1/x', 'C:\\Users\\Müller Bo'), 'file:///~/x');
  const wang = encodeURIComponent('王芳王芳王芳');
  assert.strictEqual(withoutHome(`file:///C:/Users/${wang}~1/x`, 'C:\\Users\\王芳王芳王芳王芳王'), 'file:///~/x');
  assert.strictEqual(withoutHome('key /c/Users/Ada Smith/.ssh/id', 'C:\\Users\\Ada Smith'), 'key ~/.ssh/id');
  assert.strictEqual(withoutHome('/abc/Users/Ada/x', 'C:\\Users\\Ada'), '/abc/Users/Ada/x');
});

await c.check('a long run of slashes is read once', () => {
  const began = performance.now();
  for (const slash of ['\\', '%5C']) withoutHome(slash.repeat(60_000), '\\\\srv\\home\\Ada');
  assert.ok(performance.now() - began < 1000, `${Math.round(performance.now() - began)} ms`);
});

await c.check('a longer Windows folder name is not the home folder, and neither is a drive', () => {
  const others = [
    'C:\\Users\\Adam\\x',
    'C:\\Users\\Ada.WORK\\x',
    'C:\\Users\\Ada-2\\x',
    'C:\\Users\\Ada_2\\x',
    'C:\\Users\\Adaë\\x',
    'file:///C:/Users/Ada%20Smith/x',
    'file:///C:/Users/Ada%C3%AB/x',
    'D:\\Users\\Ada\\x',
  ];
  for (const at of others) assert.strictEqual(withoutHome(at, 'C:\\Users\\Ada'), at);
  assert.strictEqual(withoutHome('C:\\Windows\\x', 'C:\\'), 'C:\\Windows\\x');
});

await c.check('a file’s name is all that is kept of a Windows path, and of a frame in one', () => {
  assert.strictEqual(fileName('C:\\Users\\Ada\\fenmyr\\main.js'), 'main.js');
  assert.strictEqual(fileName('C:\\Users\\Ada/fenmyr\\main.js'), 'main.js');
  assert.strictEqual(fileName('C:\\Users\\Ada#1\\main.js'), 'main.js', 'a # in a folder’s name ends nothing');
  assert.strictEqual(fileName('app.js?from=/home/ada'), 'app.js');
  assert.strictEqual(fileName('file:///C:/Users/Ada/web/dist/app.js?from=C:\\Users\\Ada'), 'app.js');
  const stack = [
    "Error: ENOENT, open 'C:\\Users\\Ada\\a.md'",
    '    at draw (C:\\Users\\Ada\\fenmyr\\dist\\main.js:12:5)',
    '    at C:\\Users\\Ada\\fenmyr\\dist\\main.js:13:5',
    '    at async load (file:///C:/Users/Ada/fenmyr/dist/main.js:14:5)',
    '    at file:///C:/Users/Ada/fenmyr/dist/main.js:15:5',
    '    at C:\\Users\\Ada\\my (old) work\\main.js:16:5',
    '    at async file:///C:/Users/Ada/my%20(old)/main.js:17:5',
  ];
  assert.strictEqual(
    trimStack(stack.join('\n')),
    'draw main.js:12:5 | main.js:13:5 | async load main.js:14:5 | main.js:15:5 | main.js:16:5 | main.js:17:5',
  );
  const bracketed = ['Error: x', '    at /home/ada (old)/main.js:1:2', '    at \\\\srv\\ada (old)\\main.js:3:4'];
  assert.strictEqual(trimStack(bracketed.join('\n')), 'main.js:1:2 | main.js:3:4', 'on Linux and on a server too');
});

await c.check('what a page error leaves, from whatever the page sent', () => {
  const page = pageFields({
    kind: 'error',
    message: 'boom\n at x',
    source: 'file:///home/me/fenmyr/web/dist/app.js',
    line: 12,
    col: 3.5,
    stack: 'Error: boom\n    at draw (file:///home/me/fenmyr/web/dist/app.js:12:3)\n    at <anonymous>',
  });
  // as the line is written: what is undefined is left out, and a column that is not a whole number is not kept
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page)), {
    event: 'error',
    message: 'boom at x',
    source: 'app.js',
    line: 12,
    stack: 'draw app.js:12:3',
  });
  const wide = { kind: 'rejection', message: 'm', board: { cards: [{ body: 'SECRET' }] }, body: 'SECRET' };
  const sneaky = pageFields(wide);
  assert(!JSON.stringify(sneaky).includes('SECRET'), 'only the fields of the op are read');
  assert.strictEqual(sneaky.event, 'rejection');
  assert.strictEqual(
    pageFields({ kind: 'rejection', message: 'git said: /home/me/x', code: 'failed' }).message,
    undefined,
    'a bridge call that failed with words from outside is logged by its code',
  );
  assert.strictEqual(
    pageFields({ kind: 'rejection', message: 'That note is not in the vault.', code: 'missing' }).message,
    'That note is not in the vault.',
  );
  assert.strictEqual(pageFields({ kind: 'error', message: 'm', dropped: 7 }).dropped, 7);
  assert.strictEqual(pageFields({ kind: 'error', message: 'm', line: -4, dropped: Number.NaN }).line, undefined);
});

await c.check('an error nothing caught in the host: its class, words and frames', () => {
  assert.deepStrictEqual(thrownFields('a secret string'), { error: 'string' });
  assert.strictEqual(thrownFields(new TypeError('x is not a function')).error, 'TypeError');
  assert.strictEqual(thrownFields(new TypeError('x is not a function')).message, 'x is not a function');
});

await c.check('the page’s limit: a burst, then one more as time passes, and a count of what was held back', () => {
  const limit = errorLimit(3, 1000);
  const sent = [0, 0, 0].map(() => limit.take(0));
  assert.deepStrictEqual(sent, [
    { send: true, dropped: 0 },
    { send: true, dropped: 0 },
    { send: true, dropped: 0 },
  ]);
  assert.deepStrictEqual([limit.take(1), limit.take(2)], [{ send: false }, { send: false }], 'a loop is held back');
  assert.deepStrictEqual(
    limit.take(1500),
    { send: true, dropped: 2 },
    'time lets one more go, and says how many it held',
  );
  assert.deepStrictEqual(limit.take(1501), { send: false });
  assert.deepStrictEqual(limit.take(10_000), { send: true, dropped: 1 });
});

fs.rmSync(root, { recursive: true, force: true });
c.done();
console.log('HOST LOG OK');
