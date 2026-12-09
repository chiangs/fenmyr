// The library of tests/support/library.ts for a plain Node test, on the browser's bridge from tests/support/nodePage.ts:
// seeding it, opening one of its boards, running Myra's reply through the effects her replies run, and reading back
// what was saved. The test imports nodePage first and awaits startPage before any of it.
import type { Folder } from '../../src/shared/model.ts';
import { parseBoard, parseLibrary } from '../../src/shared/model.ts';
import { parseReply } from '../../src/shared/myraReply.ts';
import { session } from '../../src/web/core/state.ts';
import { closeHome } from '../../src/web/library/home.ts';
import { loadLib } from '../../src/web/library/nesting.ts';
import { refreshBoards } from '../../src/web/library/rowMenu.ts';
import { effectsOf, runEffects } from '../../src/web/myra/effects.ts';
import { FOLDERS, type Kinds, LISTS, PROJECTS, SEEDED, type Stored } from './library.ts';

// The seeded library and nothing else, with the person on board `on` and Home closed. `more` adds folders.
export async function startOn(on: string, more: Folder[] = []) {
  // closing Home redraws the library without waiting, so that redraw is over before the library is seeded
  closeHome();
  await refreshBoards();
  localStorage.clear();
  for (const b of SEEDED) {
    const board = parseBoard(b);
    if (board) await Fenmyr.save(board);
  }
  await Fenmyr.saveFolders({ projects: PROJECTS, folders: [...FOLDERS, ...more], order: {} });
  await loadLib();
  const board = await Fenmyr.load(on);
  if (!board) throw new Error(`no board ${on} in the seeded library`);
  session.board = { name: '', cards: [], wires: [], tray: [], ...board };
}

export async function stored(): Promise<Stored> {
  const { projects, folders } = parseLibrary(await Fenmyr.folders());
  return { projects, folders, boards: await Fenmyr.list() };
}

export async function makes<K extends keyof Kinds>(kind: K, act: () => Promise<unknown>): Promise<Kinds[K]> {
  const before = new Set(LISTS[kind](await stored()).map(x => x.id));
  await act();
  const fresh = LISTS[kind](await stored()).filter(x => !before.has(x.id)),
    [only] = fresh;
  if (!only || fresh.length !== 1) throw new Error(`expected one new ${kind}, found ${fresh.length}`);
  return only;
}

// Her reply, read where it enters and run as the chat runs it once the board has changed. Returns what she says of the
// library, which follows her own words in her line, and throws if an effect failed.
export async function reply(raw: Record<string, unknown>): Promise<string[]> {
  const sees = { sel: [], pictures: false, vaults: [], web: false, added: [] },
    held = {
      reply: parseReply(raw),
      q: '',
      ctx: { asked: true, used: [], sees },
      pictures: [],
      template: null,
      notes: [],
    },
    ran = await runEffects(effectsOf(held), []);
  if (ran.failed.length) throw new Error(ran.failed.join(' '));
  return ran.told;
}
