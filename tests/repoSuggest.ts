// The folder a project's repo is offered (src/host/repoSuggest.ts), in a home folder made for each check: named after
// the project under ~/fenmyr-projects, never inside a git repo, never beside a name that differs only in capitals (which a
// Mac's drive takes for the same folder), and empty or new, with -2 and on when one is taken.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeFolder, problemWith, suggestIn } from '../src/host/repoSuggest.ts';
import { checks } from './support/checks.ts';

const homes: string[] = [];
const home = () => {
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-suggest-')));
  homes.push(h);
  return h;
};
const at = (h: string, ...parts: string[]) => path.join(h, ...parts);
const offered = (h: string, name: string) => {
  const s = suggestIn(h, name);
  return s.kind === 'free' ? path.relative(h, s.path) : s.kind;
};

const c = checks();
try {
  await c.check('a new home offers ~/fenmyr-projects/<name>, named as GitHub would name the repo', () => {
    const h = home(),
      s = suggestIn(h, 'Acme Checkout!');
    assert.deepStrictEqual(s, {
      kind: 'free',
      path: at(h, 'fenmyr-projects', 'acme-checkout'),
      shown: path.join('~', 'fenmyr-projects', 'acme-checkout'),
    });
    assert.ok(!fs.existsSync(at(h, 'fenmyr-projects')), 'offering makes nothing');
  });

  await c.check('a folder that isn’t empty is passed over for the next free name', () => {
    const h = home();
    for (const n of ['acme', 'acme-2']) {
      fs.mkdirSync(at(h, 'fenmyr-projects', n), { recursive: true });
      fs.writeFileSync(at(h, 'fenmyr-projects', n, 'notes.txt'), 'mine');
    }
    fs.writeFileSync(at(h, 'fenmyr-projects', 'acme-3'), 'a file, not a folder');
    assert.strictEqual(offered(h, 'Acme'), path.join('fenmyr-projects', 'acme-4'));
  });

  await c.check('an empty folder of that name is offered as it is', () => {
    const h = home();
    fs.mkdirSync(at(h, 'fenmyr-projects', 'acme'), { recursive: true });
    assert.strictEqual(offered(h, 'Acme'), path.join('fenmyr-projects', 'acme'));
  });

  await c.check('a name that differs only in capitals is a clash, for the project and for fenmyr-projects', () => {
    const h = home();
    fs.mkdirSync(at(h, 'fenmyr-projects', 'Acme'), { recursive: true });
    assert.strictEqual(offered(h, 'Acme'), path.join('fenmyr-projects', 'acme-2'), 'Acme beside acme');
    const other = home();
    fs.mkdirSync(at(other, 'Fenmyr-Projects'));
    assert.strictEqual(offered(other, 'Acme'), 'none', '~/fenmyr-projects is not offered beside ~/Fenmyr-Projects');
    assert.match(problemWith(at(other, 'fenmyr-projects', 'acme')) ?? '', /other capitals/);
  });

  await c.check('nothing inside a git repo is offered, the app’s own clone included', () => {
    const h = home();
    fs.mkdirSync(at(h, '.git'));
    assert.strictEqual(offered(h, 'Acme'), 'none', 'a home folder that is a repo offers nothing');
    const clone = home();
    fs.mkdirSync(at(clone, 'fenmyr-projects', '.git'), { recursive: true });
    assert.strictEqual(offered(clone, 'Acme'), 'none', 'fenmyr-projects inside a repo offers nothing');
    const inside = home();
    fs.mkdirSync(at(inside, 'fenmyr-projects', 'acme'), { recursive: true });
    fs.writeFileSync(at(inside, 'fenmyr-projects', 'acme', '.git'), 'gitdir: elsewhere');
    assert.strictEqual(offered(inside, 'Acme'), path.join('fenmyr-projects', 'acme-2'), 'a worktree’s .git file');
    assert.match(problemWith(at(clone, 'fenmyr-projects', 'acme')) ?? '', /inside a git repo/);
  });

  await c.check('making the folder refuses one the suggestion wouldn’t offer, and makes one it would', () => {
    const h = home();
    fs.mkdirSync(at(h, 'fenmyr-projects', 'acme'), { recursive: true });
    fs.writeFileSync(at(h, 'fenmyr-projects', 'acme', 'notes.txt'), 'mine');
    assert.throws(() => makeFolder(at(h, 'fenmyr-projects', 'acme')), /isn’t empty/);
    assert.throws(() => makeFolder('relative/acme'), /full path/);
    makeFolder(at(h, 'fenmyr-projects', 'acme-2'));
    assert.deepStrictEqual(fs.readdirSync(at(h, 'fenmyr-projects', 'acme-2')), []);
  });
} finally {
  for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
}
c.done();
