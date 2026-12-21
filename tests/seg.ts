// The segmented control (src/web/ui/seg.ts): the pill sits on the chosen option after every click, arrow key and resize,
// including when a button grows inside a group whose own size does not change; the preview's device bar slides it with
// one transition, none in Calm, and shows no pill at a width that is no device's; aria-checked and the Tab order follow
// the choice. Every Settings tab is visited and its pills are the chosen buttons' boxes; the tabs are a tablist, and Right
// moves to the next tab. tests/segDialogs.ts looks at the groups in the dialogs, the picker and the doc's menus.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { showBoards } from './support/prototype.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { rect, still } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-seg-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

const l = await launch({ settings: { motion: true } });
const { page } = l;

type Seen = {
  pill: { x: number; width: number };
  button: { x: number; width: number } | null;
  none: boolean;
  opacity: string;
  checked: (string | null)[];
  on: (string | undefined)[];
  tabbable: (string | undefined)[];
};

// where the pill is drawn, from the page's own computed style once nothing moves, against where the chosen button is
const look = async (selector: string): Promise<Seen> => {
  await still(page);
  return page.evaluate((sel): Seen => {
    const group = document.querySelector(sel);
    if (!group) throw new Error(`no ${sel}`);
    const chosen = group.querySelector('button.on'),
      style = getComputedStyle(group, '::before'),
      from = group.getBoundingClientRect(),
      b = chosen?.getBoundingClientRect();
    const buttons = [...group.querySelectorAll('button')];
    return {
      pill: { x: from.left + (Number.parseFloat(style.translate) || 0), width: Number.parseFloat(style.width) },
      button: b ? { x: b.left, width: b.width } : null,
      none: group.hasAttribute('data-none'),
      opacity: style.opacity,
      checked: buttons.map(x => x.getAttribute('aria-checked') ?? x.getAttribute('aria-selected')),
      on: buttons.filter(x => x.classList.contains('on')).map(x => x.dataset.v),
      tabbable: buttons.filter(x => x.tabIndex === 0).map(x => x.dataset.v),
    };
  }, selector);
};

const onChosen = async (selector: string, what: string) => {
  const seen = await look(selector);
  assert.ok(seen.button, `${what}: an option is chosen`);
  assert.ok(
    Math.abs(seen.pill.x - seen.button.x) <= 0.5,
    `${what}: the pill starts at the button (${JSON.stringify(seen)})`,
  );
  assert.ok(
    Math.abs(seen.pill.width - seen.button.width) <= 0.5,
    `${what}: the pill is as wide as the button (${JSON.stringify(seen)})`,
  );
  assert.strictEqual(seen.opacity, '1', `${what}: the pill shows`);
  return seen;
};

try {
  // the preview's device bar, on a prototype board
  const react = await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Counter', stack: 'react' });
    await window.Fenmyr.save({
      id: 'rb',
      name: 'Counter',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [],
      wires: [],
      tray: [],
    });
    return proto.dir;
  }, repo);
  assert.ok(react, 'the prototype exists');
  // a choice among its controls, for the group above the preview
  fs.writeFileSync(
    path.join(repo, react, 'src/tweaks.json'),
    JSON.stringify({
      mood: { kind: 'choice', label: 'Mood', options: ['Calm', 'Bold', 'Loud'], value: 'Calm' },
    }),
  );
  await page.evaluate(async () => {
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('rb');
  });
  const bar = '[data-pv-dev]';
  await page.waitForSelector(`${bar} button.on`);
  await onChosen(bar, 'a React prototype opens on Phone');
  await page.waitForSelector('.pv-knobs .seg[data-k="mood"] button.on');
  await pillsIn(page, '.pv-knobs', 'the prototype’s own controls');

  // the page keeps what the pill's transitions were in a data attribute, one per line
  await page.evaluate(() => {
    window.addEventListener(
      'transitionrun',
      e => {
        if (e.pseudoElement !== '::before' || !(e.target instanceof Element)) return;
        const root = document.documentElement;
        root.dataset.pillRuns = `${root.dataset.pillRuns ?? ''}${e.target.className}:${e.propertyName}\n`;
      },
      true,
    );
  });
  // a transition starts at the next style recalculation, so the page is let settle first
  const ran = async () => {
    await still(page);
    return page.evaluate(() => {
      const root = document.documentElement,
        runs = (root.dataset.pillRuns ?? '').split('\n').filter(Boolean);
      delete root.dataset.pillRuns;
      return runs;
    });
  };

  await ran();
  await page.click(`${bar} [data-v="desktop"]`);
  let moved = await ran();
  assert.strictEqual(
    moved.filter(m => m.endsWith(':translate')).length,
    1,
    `clicking Desktop after Phone starts one move of the pill (saw ${moved.join(', ')})`,
  );
  const desktop = await onChosen(bar, 'Desktop');
  assert.deepStrictEqual(desktop.checked, ['false', 'false', 'true'], 'aria-checked follows the choice');
  assert.deepStrictEqual(desktop.tabbable, ['desktop'], 'and only the chosen option is in the Tab order');

  await page.evaluate(() => document.body.classList.add('calm'));
  await ran();
  await page.click(`${bar} [data-v="phone"]`);
  moved = await ran();
  assert.deepStrictEqual(moved, [], 'with Calm on the pill starts no transition');
  await onChosen(bar, 'Phone in Calm');
  await page.evaluate(() => document.body.classList.remove('calm'));

  // a width dragged to that is no device's
  const handle = await rect(page, '.pv-handle');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 40, handle.y + handle.height / 2, { steps: 4 });
  await page.mouse.up();
  const off = await look(bar);
  assert.strictEqual(off.opacity, '0', 'a width that is no device leaves no pill');
  assert.deepStrictEqual(off.on, [], 'and no option marked');
  assert.deepStrictEqual(off.checked, ['false', 'false', 'false'], 'and none checked');
  assert.strictEqual(off.tabbable.length, 1, 'but the group is still reachable with Tab');
  await page.click(`${bar} [data-v="tablet"]`);
  const back = await onChosen(bar, 'Tablet after no choice');
  assert.deepStrictEqual(back.checked, ['false', 'true', 'false']);

  // Settings, Appearance
  await showBoards(page);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  const theme = '#settings .seg[data-seg="theme"]';
  await onChosen(theme, 'Settings opens on the saved theme');
  for (const v of ['light', 'dark', 'system', 'dark']) {
    await page.click(`${theme} [data-v="${v}"]`);
    const seen = await onChosen(theme, `after a click on ${v}`);
    assert.deepStrictEqual(seen.on, [v], `${v} is the one marked`);
    assert.strictEqual(seen.checked.filter(c => c === 'true').length, 1, 'and the one checked');
  }

  await page.focus(`${theme} button.on`);
  const chosenNow = async () => (await look(theme)).on[0];
  assert.strictEqual(await chosenNow(), 'dark');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await chosenNow(), 'system', 'Right moves to the next option');
  await onChosen(theme, 'after Right');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await chosenNow(), 'light', 'Right on the last option wraps to the first');
  await page.keyboard.press('ArrowLeft');
  assert.strictEqual(await chosenNow(), 'system', 'Left on the first option wraps to the last');
  await page.keyboard.press('Home');
  assert.strictEqual(await chosenNow(), 'light', 'Home goes to the first');
  await page.keyboard.press('End');
  assert.strictEqual(await chosenNow(), 'system', 'End goes to the last');
  await onChosen(theme, 'after the keys');
  assert.strictEqual(
    await page.evaluate(sel => document.activeElement === document.querySelector(`${sel} button.on`), theme),
    true,
    'and the keys leave focus on the chosen option',
  );

  // groups on tabs that were hidden when Settings drew them sit on their choice once shown
  const tabs = await page.evaluate(() =>
    [...document.querySelectorAll('#setTabs [data-tab]')].map(t => t.getAttribute('data-tab')),
  );
  let seenGroups = 0;
  for (const tab of tabs) {
    await page.click(`#setTabs [data-tab="${tab}"]`);
    await still(page);
    const keys = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#settings .seg[data-seg]')]
        .filter(g => g.offsetParent)
        .map(g => g.dataset.seg),
    );
    for (const key of keys) {
      await onChosen(`#settings .seg[data-seg="${key}"]`, `the ${key} choice on ${tab}`);
      seenGroups++;
    }
    // the tabs themselves are a group too, and the one clicked is the one marked
    assert.ok((await pillsIn(page, '#settings', `the ${tab} tab`)) >= 1, `the ${tab} tab shows its groups`);
    assert.strictEqual(await chosenIn(page, '#setTabs'), tab, `${tab} is the chosen tab`);
  }
  assert.ok(seenGroups >= 5, `the sweep reached the groups (${seenGroups})`);

  // the tabs are a tablist: one tab selected, and Right moves to the next one and shows its section
  assert.deepStrictEqual(
    await page.evaluate(() => {
      const strip = document.getElementById('setTabs');
      return [
        strip?.getAttribute('role'),
        ...[...(strip?.querySelectorAll('button') ?? [])].map(b => `${b.getAttribute('role')}:${b.ariaSelected}`),
      ];
    }),
    ['tablist', ...tabs.map(t => `tab:${t === 'about' ? 'true' : 'false'}`)],
    'the strip is a tablist of tabs, with the last one visited selected',
  );
  await page.click('#setTabs [data-tab="general"]');
  await page.focus('#setTabs button.on');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await chosenIn(page, '#setTabs'), tabs[1], 'Right on the Settings tabs moves to the next tab');
  await still(page);
  assert.strictEqual(
    await page.locator(`#settings section[data-tab="${tabs[1]}"]`).first().isVisible(),
    true,
    'and shows that tab’s sections',
  );
  assert.strictEqual(await page.locator('#settings section[data-tab="general"]').first().isVisible(), false);
  await pillsIn(page, '#setTabs', 'the tabs after Right');

  // in the dark look the chosen tab has a pill and a label that is not the others' colour (it was a label with no pill)
  await page.click('#setTabs [data-tab="appearance"]');
  await page.click(`${theme} [data-v="dark"]`);
  await still(page);
  const dark = await page.evaluate(() => {
    const strip = document.getElementById('setTabs'),
      chosen = strip?.querySelector('button.on'),
      other = strip?.querySelector('button:not(.on)');
    return {
      pill: strip ? getComputedStyle(strip, '::before').backgroundColor : '',
      chosen: chosen ? getComputedStyle(chosen).color : '',
      other: other ? getComputedStyle(other).color : '',
      dark: document.body.classList.contains('dark'),
    };
  });
  assert.strictEqual(dark.dark, true, 'the page is dark');
  assert.notStrictEqual(dark.pill, 'rgba(0, 0, 0, 0)', 'the chosen tab has a pill in the dark look');
  assert.notStrictEqual(dark.chosen, dark.other, 'and its label is not the others’ colour');
  await pillsIn(page, '#settings', 'the tabs in the dark look');
  await page.click(`${theme} [data-v="light"]`);

  // a window resize
  await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1100, 760));
  await onChosen(theme, 'after the window is resized');

  // a button grows inside a group whose own width stays as it was, as when a font loads into a group stretched to its
  // column: only a watch on the buttons sees it
  await page.evaluate(sel => {
    const group = document.querySelector<HTMLElement>(sel);
    if (!group) return;
    group.style.width = `${group.getBoundingClientRect().width}px`;
    group.style.overflow = 'visible';
    for (const b of group.querySelectorAll('button')) b.style.padding = '7px 16px';
  }, theme);
  await onChosen(theme, 'after its buttons grow inside a group of the same width');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
