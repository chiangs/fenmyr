// The segmented control every React prototype gets. With no window: its component and stylesheet compile; the React
// starter holds both files and the plain HTML one neither; the ensure step writes what is missing, leaves an edited
// copy alone and keeps the slider's files out of its way; and a build runs it for a prototype made before the control,
// before the builder starts. Then in a built page: the pill sits on the chosen option after a click, after each key and
// after the buttons change size, and a group with no choice has no pill.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, transform } from 'esbuild';
import { _electron as electron } from 'playwright';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { SEG_FILES } from '../src/host/protoSeg.ts';
import { SLIDER_FILES } from '../src/host/protoSlider.ts';
import { STARTERS } from '../src/host/protoStarter.ts';
import { ensureUiFiles } from '../src/host/protoUi.ts';
import type { BuildEvent } from '../src/shared/build.ts';
import { HEADLESS, ROOT } from './support/launch.ts';
import { still } from './support/settled.ts';

const TSX = 'src/ui/Seg.tsx',
  CSS = 'src/ui/seg.css';
assert.deepStrictEqual(Object.keys(SEG_FILES).toSorted(), [CSS, TSX].toSorted(), 'the control is these two files');
const tsx = SEG_FILES[TSX] ?? '',
  css = SEG_FILES[CSS] ?? '';

await transform(tsx, { loader: 'tsx', jsx: 'automatic' });
await transform(css, { loader: 'css' });
assert.match(tsx, /import '\.\/seg\.css'/, 'the component brings its stylesheet');
assert.match(tsx, /role="radiogroup"/, 'and is a radio group');
assert.match(css, /prefers-reduced-motion/, 'the stylesheet turns its motion off for those who ask');
assert.doesNotMatch(css, /box-shadow/, 'the pill has no edge');

const react = STARTERS.react('Checkout');
assert.equal(react[TSX], tsx, 'a new React prototype starts with the component');
assert.equal(react[CSS], css, 'and its stylesheet');
assert.deepStrictEqual(
  Object.keys(STARTERS.html('Checkout')).filter(f => f.startsWith('src/')),
  [],
  'a plain HTML prototype has neither',
);

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-proto-seg-')));
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const put = (root: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
};

// a folder without them gets both
const fresh = path.join(work, 'fresh');
fs.mkdirSync(fresh);
ensureUiFiles(fresh);
assert.equal(read(fresh, TSX), tsx, 'a folder without them gets the component');
assert.equal(read(fresh, CSS), css, 'and the stylesheet');

// an edited component stays and the missing stylesheet comes back; a prototype that has the slider only gains the control
const edited = path.join(work, 'edited');
put(edited, TSX, '// mine\n');
for (const [rel, body] of Object.entries(SLIDER_FILES)) put(edited, rel, `// my copy of ${rel}\n${body}`);
ensureUiFiles(edited);
assert.equal(read(edited, TSX), '// mine\n', 'an edited component is left as it is');
assert.equal(read(edited, CSS), css, 'while the missing stylesheet is written');
for (const rel of Object.keys(SLIDER_FILES))
  assert(read(edited, rel).startsWith('// my copy'), `an edited slider file (${rel}) is left as well`);

const older = path.join(work, 'older');
for (const [rel, body] of Object.entries(SLIDER_FILES)) put(older, rel, body);
ensureUiFiles(older);
assert.equal(read(older, TSX), tsx, 'a prototype made with the slider gains the segmented control');

// A build of a prototype made before the control: the files are there when the builder starts and are not in the
// build's changed files.
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');
const repo = path.join(work, 'acme');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
fs.mkdirSync(repo);
git('init', '-q', '-b', 'main');
for (const [f, body] of Object.entries(STARTERS.react('Older')))
  if (!(f in SEG_FILES)) put(repo, path.join('prototypes/older', f), body);
git('add', '-A');
git('commit', '-qm', 'Start');
const end = Promise.withResolvers<BuildEvent>();
let there: string[] = [];
const agent: CodeAgent = async ({ cwd }) => {
  there = [TSX, CSS].filter(f => fs.existsSync(path.join(cwd, f)));
  return 'Done.\nCARDS: none\nNEXT: none';
};
const send = (e: BuildEvent) => {
  if (e.type === 'done' || e.type === 'error') end.resolve(e);
};
const request = { root: repo, dir: 'prototypes/older', stack: 'react', request: 'Add a device choice' } as const;
assert.equal(startBuild(request, send, agent).kind, 'started');
const last = await end.promise;
assert(last.type === 'done', `the build ends well: ${last.type === 'error' ? last.text : last.type}`);
assert.deepStrictEqual(
  there.toSorted(),
  [CSS, TSX].toSorted(),
  'a React prototype has the control when the builder starts',
);
assert.deepStrictEqual(last.files, [], 'and the build counts no file as changed');

// The built page. A prototype's page with four groups: three options of different widths, a small one, one with
// no choice and one stretched to its column. esbuild bundles it the way a prototype's own bundler would.
const site = path.join(work, 'site');
ensureUiFiles(site);
put(
  site,
  'src/main.tsx',
  `import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Seg } from './ui/Seg.tsx';

const devices = [
  { value: 'phone', label: 'Phone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'desktop', label: 'Desktop and wide' },
];

function App() {
  const [device, setDevice] = useState<string | null>('tablet');
  const [size, setSize] = useState<string | null>('b');
  const [none, setNone] = useState<string | null>(null);
  const [stretched, setStretched] = useState<string | null>('tablet');
  return (
    <div style={{ padding: 24, display: 'grid', gap: 16, justifyItems: 'start', font: '14px sans-serif' }}>
      <Seg label="Device" options={devices} value={device} onChange={setDevice} />
      <Seg label="Size" small options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'Bee' }]} value={size} onChange={setSize} />
      <Seg label="Nothing yet" options={devices} value={none} onChange={setNone} />
      <div className="column">
        <Seg label="Stretched" options={devices} value={stretched} onChange={setStretched} />
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
`,
);
// .column holds a group of a fixed size, which keeps it when its buttons change, as a group stretched to its column does
put(
  site,
  'index.html',
  '<!doctype html><meta charset="utf-8"><style>.column{width:700px}.column .seg{display:flex;width:100%;height:44px}</style><div id="root"></div><script src="out/main.js"></script><link rel="stylesheet" href="out/main.css">',
);
await build({
  entryPoints: [path.join(site, 'src/main.tsx')],
  outdir: path.join(site, 'out'),
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  nodePaths: [path.join(ROOT, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
});
put(
  work,
  'main.cjs',
  `const { app, BrowserWindow } = require('electron');
// held in a variable: a window nothing refers to is collected, and closing it ends the app
let win;
app.whenReady().then(() => {
  win = new BrowserWindow({ width: 900, height: 600 });
  win.loadFile(process.env.SITE);
});
`,
);

const app = await electron.launch({
  args: [path.join(work, 'main.cjs'), '--no-sandbox', ...HEADLESS],
  env: { ...process.env, SITE: path.join(site, 'index.html') },
});
try {
  const page = await app.firstWindow();
  await page.waitForSelector('.seg button');
  await still(page);

  // the pill's box, read from the stylesheet's own pseudo-element, and the chosen button's box beside it
  type Boxes = { pill: number[] | null; button: number[] | null; checked: string[] };
  const boxes = (name: string): Promise<Boxes> =>
    page.evaluate(label => {
      const group = [...document.querySelectorAll<HTMLElement>('.seg')].find(
        g => g.getAttribute('aria-label') === label,
      );
      if (!group) throw new Error(`no group called ${label}`);
      const pill = getComputedStyle(group, '::before');
      const on = group.querySelector<HTMLElement>('[aria-checked="true"]');
      return {
        pill:
          pill.display === 'none'
            ? null
            : [parseFloat(pill.translate), parseFloat(pill.width), parseFloat(pill.top), parseFloat(pill.height)],
        button: on ? [on.offsetLeft, on.offsetWidth, on.offsetTop, on.offsetHeight] : null,
        checked: [...group.querySelectorAll('button')]
          .filter(b => b.getAttribute('aria-checked') === 'true')
          .map(b => b.textContent ?? ''),
      };
    }, name);
  const onChoice = async (name: string, choice: string, why: string) => {
    await still(page);
    const b = await boxes(name);
    assert.deepStrictEqual(b.checked, [choice], `${why}: ${choice} is the one choice`);
    assert(b.pill && b.button, `${why}: the pill is drawn`);
    for (const [i, v] of b.pill.entries())
      assert(Math.abs(v - (b.button[i] ?? NaN)) <= 0.5, `${why}: the pill's box ${b.pill} is the button's ${b.button}`);
  };
  const group = (name: string) => page.locator(`.seg[aria-label="${name}"]`);
  const option = (name: string, text: string) => group(name).getByRole('radio', { name: text });

  await onChoice('Device', 'Tablet', 'at the start');
  await onChoice('Size', 'Bee', 'a small group at the start');
  await onChoice('Stretched', 'Tablet', 'a stretched group at the start');
  assert.equal((await boxes('Nothing yet')).pill, null, 'a group with no choice draws no pill');

  await option('Device', 'Desktop and wide').click();
  await onChoice('Device', 'Desktop and wide', 'after a click on the widest');
  await option('Device', 'Phone').click();
  await onChoice('Device', 'Phone', 'after a click back');
  await option('Nothing yet', 'Tablet').click();
  await onChoice('Nothing yet', 'Tablet', 'after the first choice of a group with none');

  // a key moves the choice and the focus, and the ends wrap
  await option('Device', 'Phone').focus();
  const keys: [string, string][] = [
    ['ArrowRight', 'Tablet'],
    ['ArrowRight', 'Desktop and wide'],
    ['ArrowRight', 'Phone'],
    ['ArrowLeft', 'Desktop and wide'],
    ['Home', 'Phone'],
    ['End', 'Desktop and wide'],
  ];
  for (const [key, choice] of keys) {
    await page.keyboard.press(key);
    await onChoice('Device', choice, `after ${key}`);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), choice, `${key} moves the focus too`);
  }
  assert.deepStrictEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.seg')].map(
        g => [...g.querySelectorAll('button')].filter(b => b.tabIndex === 0).length,
      ),
    ),
    [1, 1, 1, 1],
    'each group has one button in the Tab order',
  );

  // the buttons change size, as when a font loads: the pill follows without being asked
  await page.addStyleTag({ content: '.seg button { font-size: 22px !important; letter-spacing: 1px; }' });
  await onChoice('Device', 'Desktop and wide', 'after the buttons grew');
  await onChoice('Size', 'Bee', 'and in the small group');
  await onChoice('Stretched', 'Tablet', 'and in a group whose own size did not change');
} finally {
  await app.close();
}

fs.rmSync(work, { recursive: true, force: true });
console.log('proto seg: ok');
