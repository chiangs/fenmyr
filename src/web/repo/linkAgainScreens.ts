// What the Repo… dialog says when a project is linked to a repo that has its boards already: the question before a link
// takes boards out of it, the stop for a folder with a board that isn't on this computer (linkLeaving.ts), and what the
// link merged in.
import { esc } from '../ui/dom.ts';
import { BACK, btns, button, CLOSE, note } from './dialogParts.ts';
import type { Step } from './linkScreens.ts';
import { plural } from './states.ts';
import type { ReadIn } from './sync.ts';

const names = new Intl.ListFormat('en-GB');
const bold = (name: string) => {
  const words = esc(name);
  return `<b>${words}</b>`;
};

export function leavingScreen({ boards, inside }: Extract<Step, { kind: 'leaving' }>) {
  const one = boards.length === 1 && !inside,
    more = inside ? [`${plural(inside, 'board')} inside ${boards.length === 1 ? 'it' : 'them'}`] : [],
    which = names.format([...boards.map(bold), ...more]),
    it = one ? 'it' : 'them',
    said = one
      ? `The repo has the board ${which}, which is in Not synced here.`
      : `The repo has these boards, which are in Not synced here: ${which}.`,
    then = `Linking takes ${it} out of the repo, and out of GitHub when you next commit and push.`,
    take = button('leaveTake', `Take ${it} out`, 'danger'),
    keep = button('leaveKeep', `Keep ${it} in the repo`, 'hot');
  return note(`${said} ${then}`) + btns(BACK + take + keep);
}

export function heldBackScreen({ folders }: Extract<Step, { kind: 'heldBack' }>) {
  const which = names.format(folders.map(bold)),
    one = folders.length === 1,
    said = `The repo has boards in the ${one ? 'folder' : 'folders'} ${which} that aren’t on this computer yet, and here ${one ? 'it is' : 'they are'} in Not synced. Linking would take those boards out of the repo.`,
    todo = `Move ${one ? 'the folder' : 'the folders'} out of Not synced, then link again.`;
  return note(`${said} ${todo}`) + btns(CLOSE);
}

/** What the link merged in, which Myra says once and this keeps in view. */
export function cameNote({ boards, clashes }: ReadIn) {
  const removed = clashes.filter(c => c.clash.kind === 'removedThere').length,
    clashed = clashes.length - removed,
    lines = [
      boards ? `${plural(boards, 'board')} took in changes from GitHub.` : '',
      clashed
        ? `${plural(clashed, 'change')} clashed with yours, and yours ${clashed === 1 ? 'was' : 'were'} kept. Look at ${clashed === 1 ? 'it' : 'them'} before you push.`
        : '',
      removed
        ? `${plural(removed, 'board')} taken out on GitHub ${removed === 1 ? 'is' : 'are'} kept here until you choose.`
        : '',
    ].filter(Boolean);
  return lines.length ? note(lines.join(' ')) : '';
}
