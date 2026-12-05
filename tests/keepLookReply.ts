// What she is asked for and what she may answer to keep a vibe build's look, with no window. Her keys have keepLook only on
// a prototype board, her instructions say to set it when they are happy with a vibe build's look, ask to keep it or write it
// up, and not to build, and her reply's keepLook is true only when it says true.
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';
import { parseReply } from '../src/shared/myraReply.ts';

const prompt = (prototype: boolean) =>
  ask({
    request: 'I’m happy with how it looks',
    boardJSON: '{}',
    style: { name: 'Myra', chat: 'normal', emoji: true },
    commands: undefined,
    confirmed: false,
    mobbin: false,
    higgs: false,
    web: false,
    vaultNotes: [],
    vaultTasks: undefined,
    canVault: false,
    prototype,
    files: [],
    plan: undefined,
  });
const proto = prompt(true),
  other = prompt(false);

assert(
  proto.includes('set "keepLook": true, say a short line, and don\'t build'),
  'she is told to set keepLook, and not build',
);
for (const when of ["the prototype's builds are vibe builds", 'happy with how it looks', 'keep it or write it up'])
  assert(proto.includes(when), `when: ${when}`);
assert(proto.includes('as a design guide and tokens'), 'and what the app does with it');
assert(proto.includes('"followDesign": true}, "keepLook": true,'), 'keepLook is among her keys on a prototype board');
assert(!other.includes('"followDesign": true}, "keepLook"'), 'but not on a board that is not one, which has no build');

assert.strictEqual(parseReply({ keepLook: true }).keepLook, true, 'keepLook true');
for (const bad of ['yes', 1, 'true', null, {}, []])
  assert.notStrictEqual(parseReply({ keepLook: bad }).keepLook, true, `keepLook ${JSON.stringify(bad)} is not true`);
assert.strictEqual(parseReply({ say: 'hi' }).keepLook, undefined, 'a reply without it has none');
assert.deepStrictEqual(
  [parseReply({ keepLook: true, say: 'glad' }).say, parseReply({ keepLook: 'yes', say: 'glad' }).say],
  ['glad', 'glad'],
  'and her words survive it, whatever it holds',
);
console.log('keepLookReply: ok');
