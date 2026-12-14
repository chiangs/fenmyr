// A capture shows the version it was taken with, controls included: the frame gets the values that commit's
// src/tweaks.json held, not today's or ones moved and not kept, and the controls above it show those values to look at.
// Back to latest brings today's back, kept and not kept, and a control added since the capture is not shown in it.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';

const { repo } = freshRepo('fenmyr-capture-controls-');
const knobs = (extra: object, radius: number) =>
  JSON.stringify({
    radius: { kind: 'number', label: 'Border radius', min: 0, max: 40, step: 1, unit: 'px', value: radius },
    mode: { kind: 'choice', label: 'Layout', options: ['Narrow', 'Wide'], value: 'Narrow' },
    ...extra,
  });
const app = `import { useTweaks } from './tweaks';

export function App() {
  const tweaks = useTweaks();
  return <main><input className="field" style={{ borderRadius: \`\${tweaks.radius}px\` }} placeholder={String(tweaks.mode)} /></main>;
}
`;
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, ...a])
    .toString()
    .trim();
git('config', 'user.name', 'Ann');
git('config', 'user.email', 'ann@example.com');

const l = await launch();
const { page } = l;
// the frame is its own page, so it is waited on through its own frame
const frameOf = async () => {
  const f = await page
    .locator('#pr-preview iframe')
    .elementHandle()
    .then(h => h?.contentFrame());
  if (!f) throw new Error('no preview frame');
  return f;
};
const radiusIs = async (px: number) =>
  (await frameOf()).waitForFunction(want => {
    const i = document.querySelector('input.field');
    return !!i && getComputedStyle(i).borderTopLeftRadius === `${want}px`;
  }, px);
const move = (key: string, value: string) =>
  page.locator(`.pv-knobs input[data-k="${key}"]`).evaluate((i, v) => {
    if (!(i instanceof HTMLInputElement)) return;
    i.value = v;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
const labels = () => page.locator('.pv-knobs .kb > span:not(.slider)').allTextContents();
const enabled = () => page.locator('.pv-knobs :is(input, button):not([disabled])').count();
const disabled = () => page.locator('.pv-knobs :is(input, button)[disabled]').count();

try {
  await openPrototype(page, repo);
  const dir = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b?.kind === 'prototype' ? b.proto.dir : '';
  });
  const tweaksFile = path.join(repo, dir, 'src/tweaks.json');
  const write = async (json: string) => {
    fs.writeFileSync(tweaksFile, json);
    await page.click('[data-pv="refresh"]');
  };

  // A: what the capture is taken with, an extra control among them
  fs.writeFileSync(path.join(repo, dir, 'src/App.tsx'), app);
  await write(knobs({ gone: { kind: 'toggle', label: 'Gone later', value: true } }, 10));
  await radiusIs(10);
  git('add', '-A');
  git('commit', '-qm', 'A');
  const shot = git('rev-parse', 'HEAD');
  await page.click('[data-pv="capture"]');
  await page.waitForFunction(
    c => window.__fenmyr.curBoard()?.cards.some(x => Reflect.get(Object(Reflect.get(x, 'capture')), 'commit') === c),
    shot,
  );

  // B: kept since, a control gone and one added; then 12 moved and not kept
  await write(knobs({ fresh: { kind: 'text', label: 'Added later', value: 'x' } }, 10));
  await move('radius', '30');
  await radiusIs(30);
  await page.click('.kb-keep');
  await page.waitForFunction(() => !document.querySelector('.kb-keep'));
  await move('radius', '12');
  await radiusIs(12);
  assert.strictEqual(await page.locator('.kb-keep').count(), 1, 'a value is moved and not kept');

  await page
    .locator('.card.image')
    .first()
    .evaluate(el => {
      const r = el.getBoundingClientRect(),
        at = { bubbles: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1 };
      el.dispatchEvent(new PointerEvent('pointerdown', at));
      el.dispatchEvent(new PointerEvent('pointerup', at));
    });
  await page.waitForFunction(() => !document.querySelector('.pv-then')?.hasAttribute('hidden'));
  await radiusIs(10);
  const picture = await page.evaluate(() =>
    window.__fenmyr.curBoard().cards.flatMap(x => (x.type === 'image' && x.capture ? [x.src] : [])),
  );
  assert.match(String(picture), /^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.png$/, 'the capture’s picture is a file');
  // Today's values would arrive once the frame has loaded, so the capture's must still be there after a few frames.
  const shown = await frameOf();
  await shown.waitForLoadState('load');
  await shown.evaluate(
    () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))),
  );
  assert.strictEqual(
    await shown.evaluate(
      () => getComputedStyle(document.querySelector('input.field') ?? document.body).borderTopLeftRadius,
    ),
    '10px',
    'the frame keeps the values the capture was taken with',
  );
  const banner = (await page.textContent('.pv-then span')) ?? '';
  assert.match(banner, /with the controls as they were/, 'the banner says the controls are the capture’s');
  assert.match(banner, /Your files are unchanged/, 'and that the files are untouched');
  assert.deepStrictEqual(
    await labels(),
    ['Border radius10px', 'Layout', 'Gone later'],
    'the controls are the capture’s',
  );
  assert.strictEqual(await page.locator('.pv-knobs input[data-k="radius"]').inputValue(), '10', 'with its values');
  assert.strictEqual(await enabled(), 0, 'none of them can be moved');
  assert.ok((await disabled()) > 0, 'they are drawn, read only');
  assert.strictEqual(await page.locator('.kb-keep').count(), 0, 'and there is nothing to keep');
  assert.strictEqual(JSON.parse(fs.readFileSync(tweaksFile, 'utf8')).radius.value, 30, 'the files are not touched');

  await page.click('[data-pv="latest"]');
  await page.waitForFunction(() => document.querySelector('.pv-then')?.hasAttribute('hidden'));
  await radiusIs(12);
  assert.deepStrictEqual(await labels(), ['Border radius12px', 'Layout', 'Added later'], 'today’s controls are back');
  assert.strictEqual(await page.locator('.pv-knobs input[data-k="radius"]').inputValue(), '12', 'with what was moved');
  assert.strictEqual(await page.locator('.kb-keep').count(), 1, 'still not kept');
  assert.strictEqual(await disabled(), 0, 'and they can be moved again');
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('CAPTURE CONTROLS OK');
