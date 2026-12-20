// A drawing's picture, as a build is sent it, looks the way the canvas draws it: a white pen on the board's own colour is
// white inside a dark outline, not white on white, and a butter highlighter is butter let through to the paper, not
// black or missing, multiplied into the paper on a light board and not on a dark one, where multiply would turn it nearly
// black. The PNGs are read from the files the host saves for the builder, while a build holds.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type { Card, InkPoint } from '../src/shared/model.ts';
import { INKS } from '../src/web/tools/ink.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { freshRepo, showBoards } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-drawing-picture-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const l = await launch({ claude: true, settings: { theme: 'light' } });
const standIn = buildStandIn(l);
const { page } = l;

// slow along a straight line, so a pen is as wide as it gets for its size
const line: InkPoint[] = Array.from({ length: 60 }, (_, i) => [10 + i * 5, 30, i * 80]);
const drawing = (id: string, more: Record<string, string>): Card => ({
  id,
  type: 'drawing',
  x: 0,
  y: 0,
  w: 320,
  h: 60,
  ow: 320,
  oh: 60,
  pts: line,
  ...more,
});

type Pixel = number[];
// the picture's middle column and its top left corner, as red, green and blue
const looked = (file: string) =>
  page.evaluate(
    async url => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no canvas');
      g.drawImage(img, 0, 0);
      const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3);
      return {
        w: img.width,
        h: img.height,
        corner: at(2, 2),
        column: Array.from({ length: img.height }, (_, y) => at(Math.floor(img.width / 2), y)),
      };
    },
    `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`,
  );
const near = (a: Pixel, b: Pixel, by: number) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= by);

const white = drawing('white', { pen: 'pen', size: 's', ink: 'white' }),
  butter = drawing('butter', { pen: 'hi', size: 'm', ink: 'butter' });

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Sketches', stack: 'react' });
    await window.Fenmyr.save({
      id: 'pb',
      name: 'Sketches',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [],
      wires: [],
      tray: [],
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('pb');
    // a build reports its first file once its pictures are saved and its prompt is read
    const was = window.__fenmyrEvent;
    window.__fenmyrEvent = (name, data) => {
      was?.(name, data);
      if (name === 'protoBuild' && typeof data === 'object' && data !== null && 'type' in data && data.type === 'edit')
        Object.assign(window, { sketched: true });
    };
  }, repo);
  git('add', '-A');
  git('commit', '-qm', 'start');
  await still(page);

  // A build takes the pictures that fit the model's window, which here is one, so each drawing has a build of its own.
  // The stand-in holds the build once it has written its file, while the picture's file is still there to read.
  const sketched = async (card: Card, reply: string) => {
    await page.evaluate(card => {
      const M = window.__fenmyr;
      M.board.cards.splice(0, M.board.cards.length, card);
      M.renderAll();
      Object.assign(window, { sketched: false });
    }, card);
    const was = standIn.builds().length;
    standIn.next({ files: { 'src/App.tsx': `export const App = () => <h1>${reply}</h1>;\n` }, hold: true, reply });
    await page.evaluate(() =>
      window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'Build it.' } }, 'Build it.'),
    );
    await page.waitForFunction(() => Reflect.get(window, 'sketched') === true);
    const prompt = standIn.builds()[was] ?? '',
      file = /(\S+\.png) \(sketch \w+\)/.exec(prompt)?.[1];
    assert.ok(file, `${card.id} is sent as a picture: ${prompt.split('PICTURES OF THEM')[1]?.slice(0, 500)}`);
    const seen = await looked(file);
    standIn.release();
    await page.waitForFunction(
      reply => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === reply),
      reply,
    );
    return seen;
  };

  const paperText = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.match(paperText, /^rgb\(/, `the board has a colour, not ${paperText}`);
  const paper = (paperText.match(/\d+/g) ?? []).slice(0, 3).map(Number);

  const inWhite = await sketched(white, 'Drawn white.');
  assert.deepStrictEqual(
    [inWhite.w, inWhite.h],
    [400, 75],
    'the picture is the card’s size, drawn up to 400 px on its long edge',
  );
  assert.ok(near(inWhite.corner, paper, 2), `on the board’s colour ${paper}, not ${inWhite.corner}`);
  const inked = inWhite.column.flatMap((p, y) => (p.every(v => v >= 253) ? [y] : [])),
    dark = inWhite.column.flatMap((p, y) => (p.every(v => v <= 110) ? [y] : []));
  assert.ok(inked.length >= 2, `the white pen is white, in ${inked.length} rows of the middle column`);
  assert.ok(
    dark.some(y => y < Math.min(...inked)) && dark.some(y => y > Math.max(...inked)),
    `with a dark outline above and below it, not on its own: dark rows ${dark}`,
  );

  const hex = INKS.butter ?? '',
    ink = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)),
    middleOf = (seen: { h: number; column: Pixel[] }) => seen.column[Math.floor(seen.h / 2)] ?? [],
    apart = (a: Pixel, b: Pixel) => a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] ?? 0)), 0);
  // light board: multiply puts paper·ink/255 over the paper at .38, so each channel is paper·(1 - .38) + .38·paper·ink/255
  const multiplied = paper.map((p, i) => p * (0.62 + (0.38 * (ink[i] ?? 0)) / 255)),
    // without multiply it is the ink itself at .38
    plain = paper.map((p, i) => p * 0.62 + (ink[i] ?? 0) * 0.38),
    middle = middleOf(await sketched(butter, 'Drawn butter.'));
  assert.ok(
    near(middle, multiplied, 2),
    `the butter highlighter is ${multiplied.map(Math.round)} on this paper, not ${middle}`,
  );
  assert.ok(
    apart(middle, multiplied) < apart(middle, plain),
    `multiplied into the paper, not laid plain over it (${plain.map(Math.round)}): ${middle}`,
  );
  assert.ok((middle[0] ?? 0) - (middle[2] ?? 0) > 40, `and butter-coloured: ${middle}`);

  // a dark board gets no multiply, so the ink is laid over the paper at .38 as it always was. The mode is chosen in Settings,
  // which sets the board's colour too, and the paper is the one the picture itself has in its corner
  await showBoards(page);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await page.click('#settings [data-seg="theme"] [data-v="dark"]');
  await still(page);
  const atNight = await sketched(
      drawing('butterDark', { pen: 'hi', size: 'm', ink: 'butter' }),
      'Drawn butter at night.',
    ),
    night = atNight.corner,
    laid = night.map((p, i) => p * 0.62 + (ink[i] ?? 0) * 0.38),
    inDark = middleOf(atNight);
  assert.ok(
    night.every((v, i) => v < (paper[i] ?? 0) / 2),
    `the board is dark: ${night}`,
  );
  assert.ok(near(inDark, laid, 2), `the butter highlighter is ${laid.map(Math.round)} on a dark paper, not ${inDark}`);
} finally {
  await l.close();
}
console.log('DRAWING PICTURE OK');
