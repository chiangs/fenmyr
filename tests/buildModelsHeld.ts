// A build is answered with its id and its events follow at once: its start, each file and its end are drawn although the
// model lists, which every call that runs Claude Code asks for again after its answer, have not come back. The page took
// those events for another build's until it had the id, and the answer waited for the lists, so a build whose lists
// were slow stayed on Starting, with no start kept on its record.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildStandIn } from './support/buildStandIn.ts';
import { eventuallyFind } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';

const { work, repo } = freshRepo('fenmyr-build-models-held-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;

const block = () =>
  page.evaluate(() => {
    const m = [...document.querySelectorAll('#mcList .mc-msg.bare')].at(-1);
    return {
      head: m?.querySelector('.m-summary b')?.textContent ?? '',
      lines: [...(m?.querySelectorAll('.m-summary li') ?? [])].map(li => li.textContent ?? ''),
    };
  });
const asked = () => page.evaluate(() => Number(Reflect.get(window, 'modelsAsked')));
const WAIT = { timeout: 10000 };

try {
  await openPrototype(page, repo);
  git('add', '-A');
  git('commit', '-qm', 'start');
  // the lists come back only when the test lets them
  await page.evaluate(() => {
    const models = window.Fenmyr.models;
    const held = new Promise<void>(go => Object.assign(window, { freeModels: go }));
    Reflect.set(window, 'modelsAsked', 0);
    window.Fenmyr.models = async () => {
      Reflect.set(window, 'modelsAsked', Number(Reflect.get(window, 'modelsAsked')) + 1);
      await held;
      return models();
    };
  });
  standIn.next({
    files: {
      'src/App.tsx': 'export const App = () => <h1>One</h1>;\n',
      'src/Form.tsx': 'export const Form = () => null;\n',
    },
    pause: true,
    reply: 'Done.',
  });
  await page.evaluate(() =>
    window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'Make it.' } }, 'Make it.'),
  );

  const writing = await eventuallyFind(
    block,
    b => (b.head === 'Building…' && b.lines.includes('src/App.tsx') ? b : undefined),
    { ...WAIT, label: 'the block, building, with its first file, while the model lists are held' },
  );
  assert.ok(writing.lines.includes('src/App.tsx'), 'the file the builder wrote is on the block');
  assert.ok((await asked()) >= 1, 'and the lists were asked for again, so this is the case that was meant');

  standIn.release();
  await eventuallyFind(
    block,
    b => (/^Built in \d+ s$/.test(b.head) && b.lines.includes('src/Form.tsx +1 −0') ? b : undefined),
    { ...WAIT, label: 'the block, built, with both files, while the model lists are held' },
  );
  // the start is written to the board file after the block shows it
  await eventuallyFind(
    () => {
      const stored: { chat?: { acts?: { kind: string; start?: unknown }[] }[] } = JSON.parse(
        fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', 'pb.json'), 'utf8'),
      );
      return stored.chat?.some(m => m.acts?.some(a => a.kind === 'build' && a.start));
    },
    kept => kept || undefined,
    { ...WAIT, label: 'the build’s record in the board file, with its start, which Undo this build needs' },
  );
  assert.deepStrictEqual(l.errors, []);
  console.log('BUILD MODELS HELD OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
