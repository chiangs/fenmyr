// What Settings, General says about the boards: a bold line with the count; where they are kept, the same with or without a
// linked project; a blank line; a fixed note about what is sent along; and the Show folder button level with the top of
// the text.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { boardsSaved } from '../src/web/settings/boardsSaved.ts';
import { launch, ROOT } from './support/launch.ts';
import { freshRepo, openPrototype, showBoards } from './support/prototype.ts';

const WHERE =
  "A project linked to a repo keeps its boards in its folder, except those in Not synced. Every other board is in Fenmyr's folder.";
const NOTE =
  "Note: Using Myra when she's powered by Claude or another AI that doesn't run on this computer, or pushing a project to GitHub, sends information about your boards, projects and folders along.";

assert.strictEqual(boardsSaved(0), '0 boards', 'no boards');
assert.strictEqual(boardsSaved(1), '1 board', 'one board is singular');
assert.strictEqual(boardsSaved(3), '3 boards', 'many boards are plural');

// the words in the page before the gear is pressed are the line for one board, so they can't drift from it
const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
assert.strictEqual(
  html.match(/<b id="boardCount">([^<]*)<\/b>/)?.[1],
  boardsSaved(1),
  'the default text in index.html is the line for one board',
);

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

// what the panel shows on General after the gear is pressed, and where it is
const shown = async (page: Page) => {
  await showBoards(page);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="general"]');
  await page.locator('#boardCount').waitFor({ state: 'visible' });
  // the panel eases in by a scale, which would shrink the gaps read below
  await page.waitForFunction(() => {
    const panel = document.querySelector('#settings.on .set-panel');
    return !!panel && panel.getAnimations().length === 0;
  });
  return page.evaluate(() => {
    const line = document.getElementById('boardCount');
    const [where, small] = line?.parentElement?.querySelectorAll('small') ?? [];
    const button = document.getElementById('revealBoards');
    if (!line || !where || !small || !button) throw new Error('the boards row is missing a part');
    const w = where.getBoundingClientRect(),
      s = small.getBoundingClientRect(),
      b = button.getBoundingClientRect(),
      l = line.getBoundingClientRect();
    return {
      line: line.textContent ?? '',
      where: where.textContent ?? '',
      whereGap: w.top - l.bottom,
      note: small.textContent ?? '',
      weight: Number(getComputedStyle(line).fontWeight),
      gap: s.top - w.bottom,
      noteLine: parseFloat(getComputedStyle(small).lineHeight),
      buttonDrop: b.top - l.top,
    };
  });
};

const check = (got: Awaited<ReturnType<typeof shown>>, line: string, why: string) => {
  assert.strictEqual(got.line, line, `${why}: the bold line is ${got.line}`);
  assert.ok(got.weight >= 600, `${why}: the line is bold, weight ${got.weight}`);
  assert.strictEqual(got.where, WHERE, `${why}: where the boards are kept is ${got.where}`);
  assert.ok(got.whereGap < got.noteLine / 2, `${why}: it sits right under the bold line, ${got.whereGap}px below`);
  assert.strictEqual(got.note, NOTE, `${why}: the note under it is ${got.note}`);
  assert.ok(
    got.gap >= got.noteLine - 0.5,
    `${why}: a blank line sits between where the boards are and the note: gap ${got.gap}px, a line is ${got.noteLine}px`,
  );
  assert.ok(
    Math.abs(got.buttonDrop) <= 1,
    `${why}: Show folder is top-aligned with the text, ${got.buttonDrop}px lower`,
  );
};

// no project is linked to a repo
const plain = await launch({ boards: [board], open: 'b' });
try {
  check(await shown(plain.page), boardsSaved(1), 'no linked project');
} finally {
  await plain.close();
}

// a project linked to a repo, with a prototype in it
const { work, repo } = freshRepo('fenmyr-boards-saved-');
const linked = await launch({ boards: [board], open: 'b' });
try {
  await openPrototype(linked.page, repo);
  check(await shown(linked.page), boardsSaved(2), 'a project linked to a repo');
  assert.deepStrictEqual(linked.errors, [], 'no page errors');
} finally {
  await linked.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('boardsSaved: ok');
