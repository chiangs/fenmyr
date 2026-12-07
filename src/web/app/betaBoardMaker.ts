import { isPrerelease } from '../../shared/version.ts';
import { fit } from '../canvas/handles.ts';
import { rememberedIds } from '../core/remembered.ts';
import { appState, session } from '../core/state.ts';
import { createBoard, createFirstFolder } from '../library/create.ts';
import { closeHome } from '../library/home.ts';
import { openBoard } from '../library/openBoard.ts';
import { foldersIn, makeProject } from '../library/tree.ts';
import { newBoard } from '../model/boards.ts';
import { say } from '../myra/say.ts';
import { currentBuild, loadBuild } from '../settings/about.ts';
import { afterOnboarding, type OnboardingEnd, offerWhenTourEnds } from './afterOnboarding.ts';

// The Beta testing board for the people trying a beta build: made once for each version, in a project of its own, the
// first time onboarding ends. It is also what the beta's news card opens, for someone who upgraded and never met setup.

const NAME = 'Beta testing';
const PROJECT = 'Beta';
const OPEN = 'Open the Beta testing board';
// A new board picks its colour at random. This one has a fixed colour, so every beta tester's board looks the same in
// the Boards panel, and so do the onboarding tour's screenshots in tools/visual-diff.ts.
const COLOUR = 'sky';

// Per computer, like the rest of what is offered once. The versions that made it, so a board that was deleted does not
// come back, and the board the newest of them made, so its button finds it.
const madeFor = rememberedIds('fenmyr:betaBoards', 8);
const BOARD = 'fenmyr:betaBoard';
const madeBoard = () => {
  try {
    return localStorage.getItem(BOARD);
  } catch {
    return null;
  }
};

// One job at a time, so a button pressed while the board is still being made waits for it instead of making a second.
let working: Promise<unknown> = Promise.resolve();
const queue = <T>(job: () => Promise<T>): Promise<T> => {
  const done = working.then(job);
  // ignores on purpose: the next job waits for this one to end, whether it worked or not, and its caller sees the
  // failure through `done`
  working = done.catch(() => {});
  return done;
};

// for a test to wait on: the board has been made, or has been left alone, once this settles
export const betaBoardIdle = () => working;

const versionNow = () => currentBuild()?.version ?? '';
const betaNow = () => isPrerelease(versionNow());

// In the Beta project, which is the one with that name if there is one. Nothing is opened.
async function makeBoard(version: string) {
  const project = makeProject(PROJECT);
  const folder = foldersIn(project.id)[0] ?? (await createFirstFolder(project));
  const board = await createBoard(
    { project: project.id, folder: folder.id },
    { board: { ...newBoard(NAME, NAME), color: COLOUR } },
  );
  madeFor.add(version);
  try {
    localStorage.setItem(BOARD, board.id);
    // ignores on purpose: storage can be blocked or full; the Open button then makes the board again
  } catch {}
  return board;
}

/** Opens the board this version made, or makes it first if there is none, such as after it was deleted. The board is too
 *  big to read whole, so it opens on its first section. */
export const openBetaBoard = () =>
  queue(async () => {
    await loadBuild();
    const version = versionNow(),
      kept = madeBoard(),
      have = madeFor.has(version) && !!kept && appState.boardList.some(b => b.id === kept),
      id = have && kept ? kept : (await makeBoard(version)).id;
    closeHome();
    if (!(await openBoard(id))) return;
    const start = session.board.cards.find(c => c.type === 'section' && c.name === 'Start here');
    fit(start ? [start] : session.board.cards);
  });

async function afterEnd(end: OnboardingEnd) {
  await loadBuild();
  const version = versionNow();
  if (!betaNow() || madeFor.has(version)) return;
  await makeBoard(version);
  // a finished tour has her closing line to say it in, which offers the board first
  if (end.tour !== 'finished')
    say(`I made you a ${NAME} board in the ${PROJECT} project ✦`, 0, [
      { label: 'Open it', cls: 'next', run: openBetaBoard },
    ]);
}

export function initBetaBoard() {
  afterOnboarding(end => {
    // ignores on purpose: the Beta news card's button makes the board when it finds none
    queue(() => afterEnd(end)).catch(() => {});
  });
  offerWhenTourEnds(() => (betaNow() ? { label: OPEN, cls: 'next', run: openBetaBoard } : null));
}
