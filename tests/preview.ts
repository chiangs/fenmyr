// The preview: a React prototype bundled in the page and run in a frame that can run scripts and submit forms, and
// nothing else. It may not read Fenmyr's media, local files or the page around it; its errors and console lines come
// back; pointing at an element hands it to Myra; a package Fenmyr doesn't ship is explained.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { openCapture } from './support/openCapture.ts';
import { pasteIntoChat } from './support/paste.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-preview-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
const app = `import { useState } from 'react';
import './extra.css';

const probe = async (what: string, go: () => Promise<unknown>) => {
  try { await go(); console.log(what + ':read'); } catch { console.log(what + ':blocked'); }
};

export function App() {
  const [n, setN] = useState(0);
  return <main><button className="count p-4" onClick={() => setN(n + 1)}>Count {n}</button></main>;
}
console.log('hello from the prototype');
probe('media', () => fetch('fenmyrmedia://media/x.webm').then(r => r.text()));
probe('file', () => fetch('file:///etc/hostname').then(r => r.text()));
probe('parent', async () => parent.document.body.innerHTML);
probe('microphone', () => navigator.mediaDevices.getUserMedia({ audio: true }));
probe('camera', () => navigator.mediaDevices.getUserMedia({ video: true }));
probe('clipboard', () => navigator.clipboard.readText());
`;

// fake devices, so a refusal is the page's and not a missing microphone
const l = await launch({ flags: ['--use-fake-device-for-media-stream'] });
const { page } = l;
const logText = () => page.evaluate(() => document.querySelector('.pv-log')?.textContent ?? '');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${await logText()}`);
};

try {
  assert.strictEqual(
    await page.evaluate(() => 'Prism' in window),
    false,
    'the syntax highlighter is not loaded until the code pane colours a file',
  );
  const dir = await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const react = await window.Fenmyr.protoCreate({ root: repo, name: 'Counter', stack: 'react' });
    const plain = await window.Fenmyr.protoCreate({ root: repo, name: 'Landing', stack: 'html' });
    await window.Fenmyr.save({
      id: 'rb',
      name: 'Counter',
      folder: 'pf',
      kind: 'prototype',
      proto: react,
      cards: [],
      wires: [],
      tray: [],
    });
    await window.Fenmyr.save({
      id: 'hb',
      name: 'Landing',
      folder: 'pf',
      kind: 'prototype',
      proto: plain,
      cards: [],
      wires: [],
      tray: [],
    });
    return react.dir;
  }, repo);
  fs.writeFileSync(path.join(repo, dir, 'src/App.tsx'), app);
  fs.writeFileSync(path.join(repo, dir, 'src/extra.css'), '.count { color: rgb(1, 2, 3); }');
  fs.writeFileSync(path.join(repo, 'prototypes/landing/script.js'), "console.log('plain page ran')");

  await page.evaluate(async () => {
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('rb');
  });
  await until(async () => /hello from the prototype/.test(await logText()), 'the React prototype runs');
  const frame = page.frameLocator('#pr-preview iframe');
  // A srcdoc frame would take on the app page's policy, so the preview loads from an origin of its own
  const address = () => frame.locator('html').evaluate(() => document.URL);
  assert.match(await address(), /^fenmyrpreview:\/\/[0-9a-f-]{36}\/$/, 'the React preview loads from fenmyrpreview:');
  assert.strictEqual(await frame.locator('button.count').textContent(), 'Count 0');
  assert.strictEqual(
    await frame.locator('button.count').evaluate(b => getComputedStyle(b).color),
    'rgb(1, 2, 3)',
    'imported CSS applies',
  );
  assert.strictEqual(
    await frame.locator('button.count').evaluate(b => getComputedStyle(b).paddingTop),
    '16px',
    'Tailwind classes apply, offline',
  );
  await frame.locator('button.count').click();
  assert.strictEqual(await frame.locator('button.count').textContent(), 'Count 1', 'React state works');
  assert.match(
    await frame.locator('body').evaluate(b => getComputedStyle(b).fontFamily),
    /sans-serif/,
    'the starter’s Tailwind stylesheet applies',
  );
  const probes = ['media', 'file', 'parent', 'microphone', 'camera', 'clipboard'];
  await until(async () => {
    const said = await logText();
    return probes.every(what => new RegExp(`${what}:`).test(said));
  }, 'every probe reports');
  const said = await logText();
  for (const what of probes) assert.match(said, new RegExp(`${what}:blocked`), `the preview can’t reach ${what}`);
  assert.ok(
    await page.evaluate(
      () => document.querySelector('#pr-preview iframe')?.getAttribute('sandbox') === 'allow-scripts allow-forms',
    ),
    'scripts and forms are all the frame may run',
  );

  await page.fill('#mcInput', 'Fix this:');
  await pasteIntoChat(page, 'a long log\n'.repeat(300));
  await page.click('[data-pv="point"]');
  await frame.locator('button.count').click();
  await until(
    async () =>
      /\[this: .*main > button\.count[^“]* “Count 1” at src\/App\.tsx:10\]/.test(await page.inputValue('#mcInput')),
    'pointing hands the element to Myra’s input',
  );
  assert.ok((await page.inputValue('#mcInput')).startsWith('Fix this: [this: '), 'it adds to the words already typed');
  assert.strictEqual(
    await page.locator('#mcSees .mcs-chip.paste').count(),
    1,
    'and leaves the pasted text where it is',
  );
  assert.ok(
    await page.evaluate(() => {
      const box = document.getElementById('mcInput');
      return box instanceof HTMLTextAreaElement && box.selectionStart === box.value.length;
    }),
    'and the caret is after it',
  );
  await until(
    async () =>
      page.evaluate(() => {
        const pre = document.querySelector('.pc-text'),
          mark = pre?.querySelector('.pc-mark')?.getBoundingClientRect(),
          box = pre?.getBoundingClientRect();
        if (!pre || !mark || !box) return false;
        const style = getComputedStyle(pre),
          line =
            (mark.top - box.top + pre.scrollTop - Number.parseFloat(style.paddingTop)) /
              Number.parseFloat(style.lineHeight) +
            1;
        const text = pre.querySelector('code')?.textContent?.split('\n')[9] ?? '';
        return Math.round(line) === 10 && /<button/.test(text) && mark.top >= box.top && mark.bottom <= box.bottom;
      }),
    'and the code pane opens its file with that line marked',
  );
  assert.deepStrictEqual(
    await page.evaluate(() =>
      ['keyword', 'string', 'function'].map(k => {
        const t = document.querySelector(`.pc-text .token.${k}`);
        return !!t && getComputedStyle(t).color !== getComputedStyle(document.querySelector('.pc-text') ?? t).color;
      }),
    ),
    [true, true, true],
    'the code is coloured: keywords, strings and functions each stand out',
  );

  await page.click('[data-pv-dev] [data-v="desktop"]');
  assert.match(
    await page.evaluate(() => document.querySelector('.pv-w')?.textContent ?? ''),
    /^1280 px · \d+%$/,
    'a desktop width scales to fit',
  );
  // An edge between two pixels shows each layer under it a little, so the row below the preview changed from run to run.
  const edges = () =>
    page.evaluate(() => {
      const box = document.querySelector<HTMLElement>('.pv-frame'),
        stage = box?.parentElement?.getBoundingClientRect();
      if (!box || !stage) return null;
      const shown = box.getBoundingClientRect();
      return { gap: stage.bottom - shown.bottom, right: shown.right - stage.left };
    });
  for (const device of ['phone', 'tablet', 'desktop']) {
    await page.click(`[data-pv-dev] [data-v="${device}"]`);
    await quiet(page);
    const at = await edges();
    assert.strictEqual(at?.gap.toFixed(3), '12.000', `the ${device} preview ends on a whole pixel`);
    const right = at?.right ?? 0.5;
    assert.strictEqual(right.toFixed(3), Math.round(right).toFixed(3), `and its right edge is on a whole pixel`);
  }

  const git = (...a: string[]) =>
    execFileSync('git', ['-C', repo, ...a])
      .toString()
      .trim();
  git('config', 'user.name', 'Ann');
  git('config', 'user.email', 'ann@example.com');
  git('add', '-A');
  git('commit', '-qm', 'Counter');
  const counter = git('rev-parse', 'HEAD');
  const captures = () =>
    page.evaluate(() =>
      (window.__fenmyr.curBoard()?.cards ?? []).flatMap(c => {
        const cap: unknown = Reflect.get(c, 'capture');
        return c.type === 'image' && cap ? [{ id: c.id, commit: String(Reflect.get(Object(cap), 'commit')) }] : [];
      }),
    );
  await page.click('[data-pv="capture"]');
  await until(
    async () => (await captures())[0]?.commit === counter,
    'the camera captures a committed prototype at once',
  );
  assert.ok(
    await page.evaluate(
      id => {
        const card = document.querySelector(`.card[data-id="${id}"]`)?.getBoundingClientRect(),
          side = document.getElementById('side')?.getBoundingClientRect();
        return !!card && !!side && card.left >= side.right;
      },
      (await captures())[0]?.id,
    ),
    'a new card lands beside the widgets, not under them',
  );
  fs.writeFileSync(path.join(repo, dir, 'src/App.tsx'), 'export const App = () => <h1>Second</h1>;\n');
  await page.click('[data-pv="refresh"]');
  await until(async () => (await frame.locator('h1').textContent()) === 'Second', 'the change runs');
  await page.click('[data-pv="capture"]');
  const myra = () =>
    page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].pop()?.textContent ?? '');
  await until(
    async () => /has 1 changed file not committed[\s\S]*has to be committed before I can capture it/.test(await myra()),
    'with changes not committed, Myra says they must be committed first',
  );
  await page.locator('#mcList .m-acts button', { hasText: 'Commit and capture' }).last().click();
  await until(async () => (await captures()).length === 2, 'and offers to commit and capture');
  assert.strictEqual((await captures())[1]?.commit, git('rev-parse', 'HEAD'), 'the second capture is the new commit');
  await openCapture(page, `.card[data-id="${(await captures())[0]?.id}"]`);
  await until(async () => (await frame.locator('button.count').count()) === 1, 'clicking a capture shows its commit');
  assert.match((await page.textContent('.pv-then')) ?? '', /Your files are unchanged/, 'saying so, files untouched');
  assert.match(fs.readFileSync(path.join(repo, dir, 'src/App.tsx'), 'utf8'), /Second/);
  await page.click('[data-pv="latest"]');
  await until(async () => (await frame.locator('h1').textContent()) === 'Second', 'Back to latest');

  // bundle time, for a prototype of 13 files: seven components, App, and the starter's own
  const parts = Array.from({ length: 7 }, (_, i) => `Part${i + 1}`);
  fs.mkdirSync(path.join(repo, dir, 'src/components'), { recursive: true });
  for (const n of parts)
    fs.writeFileSync(
      path.join(repo, dir, 'src/components', `${n}.tsx`),
      `import { useState } from 'react';\nexport function ${n}() {\n  const [on, setOn] = useState(false);\n  const label = on ? 'on' : 'off';\n  return <button className="p-2 border" onClick={() => setOn(!on)}>{label}</button>;\n}\n`,
    );
  const times: number[] = [];
  for (let run = 1; run <= 3; run++) {
    const imports = parts.map(n => `import { ${n} } from './components/${n}';`).join('\n'),
      shown = parts.map(n => `<${n} key="${n}" />`).join(', ');
    fs.writeFileSync(
      path.join(repo, dir, 'src/App.tsx'),
      `${imports}\nexport function App() {\n  const all = [${shown}];\n  return <main><h1>Run ${run}</h1>{all}</main>;\n}\n`,
    );
    const t0 = Date.now();
    await page.click('[data-pv="refresh"]');
    await frame.locator('h1', { hasText: `Run ${run}` }).waitFor({ timeout: 30000 });
    times.push(Date.now() - t0);
  }
  console.log(`BUNDLE 13 files, refresh to running: ${times.join(', ')} ms`);
  assert.ok(Math.min(...times) < 3000, `a 13-file prototype rebuilds in under 3 s (${times.join(', ')} ms)`);

  fs.writeFileSync(
    path.join(repo, dir, 'src/App.tsx'),
    "import _ from 'lodash';\n// TypeScript drops imports nothing uses, so this one is used\nexport const App = () => <p>{String(_)}</p>;\n",
  );
  await page.click('[data-pv="refresh"]');
  await until(
    async () =>
      /“lodash” isn't installed in this repo's prototypes folder/.test(
        await page.evaluate(() => document.querySelector('.pv-error')?.textContent ?? ''),
      ),
    'a package Fenmyr doesn’t ship is explained',
  );

  await page.evaluate(() => window.__fenmyr.openBoard('hb'));
  await until(async () => /plain page ran/.test(await logText()), 'a plain HTML prototype runs its script');
  assert.match(await address(), /^fenmyrpreview:\/\//, 'and loads from fenmyrpreview: too');
  assert.deepStrictEqual(l.errors, []);
  console.log('PREVIEW OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
