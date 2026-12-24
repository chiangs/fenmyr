// The page the demo project's tests drive: its fetch serves the files in tests/fixtures/demo/ under a prefix the test names
// (a missing file answers 404 as it does on disk), logs what it was asked, and can be slowed, so the app is made to read
// them as it reads the real ones. Also what to hold the library and the disk against, and the ids a project's boards hold.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Launched } from './launch.ts';
import { stored } from './library.ts';
import { rec } from './zipKit.ts';
import { readBoards } from './zipUi.ts';

export const FAILED = "I couldn't add the demo project.";
const FIXTURE = path.resolve(import.meta.dirname, '..', 'fixtures', 'demo');

// the fixture's files, by path, as base64 for the page, which can't read the disk
const filesOf = (dir: string, under = ''): Record<string, string> =>
  Object.fromEntries(
    fs.readdirSync(path.join(dir, under), { withFileTypes: true }).flatMap(e => {
      const name = path.join(under, e.name);
      return e.isDirectory()
        ? Object.entries(filesOf(dir, name))
        : [[name, fs.readFileSync(path.join(dir, name)).toString('base64')]];
    }),
  );

export async function demoPage(l: Launched) {
  const { page } = l;
  const media = path.join(l.data, 'fenmyr', 'media');
  const pictures = () => (fs.existsSync(media) ? fs.readdirSync(media).sort() : []);

  const files = filesOf(FIXTURE);
  const pixel = fs.readFileSync(path.join(FIXTURE, 'media', 'pixel.png'));
  const SUM = crypto.createHash('sha256').update(pixel).digest('hex');

  // What the page's fetch finds at a folder we name, from the files given, so the app is made to read them as it reads the
  // real ones, and a missing file answers 404 as it does on disk. Anything else is fetched as usual.
  await page.evaluate(() => {
    const served = new Map<string, Record<string, string>>(),
      real = window.fetch.bind(window),
      asked: string[] = [];
    Reflect.set(window, 'asked', asked);
    Reflect.set(window, 'serve', (prefix: string, found: Record<string, string>) => served.set(prefix, found));
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        prefix = [...served.keys()].find(p => url.startsWith(p));
      if (!prefix) return real(input, init);
      asked.push(url);
      const lag = Reflect.get(window, 'lag');
      // sleeps on purpose: the network's own delay, so a second add that is not held back gets going before the first is done
      if (typeof lag === 'number') await new Promise(r => setTimeout(r, lag));
      const b64 = served.get(prefix)?.[url.slice(prefix.length)];
      if (b64 === undefined) return new Response('', { status: 404 });
      const type = url.endsWith('.png') ? 'image/png' : 'application/json';
      return new Response(
        Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)),
        { status: 200, headers: { 'Content-Type': type } },
      );
    };
  });
  const serve = (prefix: string, found: Record<string, string>) =>
    page.evaluate(([p, f]) => Reflect.get(window, 'serve')(p, f), [prefix, found] as const);
  const without = (names: string[]) => Object.fromEntries(Object.entries(files).filter(([n]) => !names.includes(n)));
  await serve('fixture/', files);

  const add = (source?: string) => page.evaluate(s => window.__fenmyr.addDemoProject(s), source);
  const remembered = () => page.evaluate(() => window.__fenmyr.demoProjectId());
  const names = (fid: string) => page.evaluate(f => window.__fenmyr.boardsOf(f), fid);

  // what the library and the disk hold, to hold against after a start that fails
  const state = async () => {
    const s = await stored(page);
    return JSON.stringify([s.projects, s.folders, s.boards.map(b => [b.id, b.name, b.folder, b.parent]), pictures()]);
  };

  // every id a project's boards hold, by board
  async function idsOf(project: string) {
    const s = await stored(page),
      folders = s.folders.filter(f => f.project === project).map(f => f.id),
      mine = s.boards.filter(b => b.folder && folders.includes(b.folder)),
      inside = s.boards.filter(b => b.parent && mine.some(m => m.id === b.parent)),
      owned = [...mine, ...inside].map(b => b.id),
      onDisk = readBoards(l.data).filter(b => owned.includes(String(b.id)));
    const list = (x: unknown) => (Array.isArray(x) ? x.map(rec) : []);
    return {
      project,
      folders,
      boards: owned,
      onDisk,
      ids: [
        project,
        ...folders,
        ...owned,
        ...onDisk.flatMap(b =>
          [...list(b.cards), ...list(b.tray), ...list(b.wires), ...list(b.trayWires)].map(x => String(x.id)),
        ),
      ],
    };
  }
  const noneShared = (a: string[], b: string[]) =>
    assert.deepStrictEqual(
      a.filter(x => b.includes(x)),
      [],
      'nothing is shared',
    );
  return { media, pictures, files, pixel, SUM, serve, without, add, remembered, names, state, idsOf, noneShared };
}
