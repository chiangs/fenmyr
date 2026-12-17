import { boardsIn } from '../../shared/boardCopy.ts';
import type { GitChange, Ops } from '../../shared/ops.ts';
import { REPO_PICTURE_MAX_WORDS, tooBigFile } from '../../shared/repos.ts';
import { plural } from './states.ts';

type Notes = Ops['commitNotes']['result'];
const quoted = (names: string[]) =>
  names.length < 2
    ? names.map(n => `“${n}”`).join('')
    : `${names
        .slice(0, -1)
        .map(n => `“${n}”`)
        .join(', ')} and “${names.at(-1)}”`;

// The boards a project's commit adds to the repo, changes and takes out, by name, so no board is published unnoticed. A
// board deleted here has no name left to give. Boards joining for the first time, as every board of a project linked
// before boards lived in its repo does, come with where to put the ones that should stay here, and after `warning`, which
// says when the repo may be public.
export function boardWords(
  changed: GitChange[],
  notes: Notes,
  nameOf: (id: string) => string | undefined,
  warning = '',
) {
  const named = (ids: string[]) => {
      const names = ids.flatMap(id => nameOf(id) ?? []),
        gone = ids.length - names.length;
      return [...names.map(n => `“${n}”`), ...(gone ? [plural(gone, 'deleted board')] : [])].join(', ');
    },
    { joining, changing, leaving } = boardsIn(changed),
    first = joinsFirst(changed, notes);
  return [
    first ? warning : '',
    joining.length ? `Joining the repo: ${named(joining)}.` : '',
    first ? 'Boards in Not synced stay on this computer.' : '',
    changing.length ? `Changed: ${named(changing)}.` : '',
    leaving.length ? `Leaving the repo: ${named(leaving)}.` : '',
    ...pictureWords(changed, notes, nameOf),
  ].filter(Boolean);
}

/** Whether a commit takes a board into the repo that no commit has held. */
export const joinsFirst = (changed: GitChange[], notes: Notes) =>
  boardsIn(changed).joining.some(id => notes.firstTime.includes(id));

// Each picture over the repo's limit that this commit leaves out for the first time, with the boards it is on. Pictures
// are named by their content, so the board is what names one to a person.
function pictureWords(changed: GitChange[], notes: Notes, nameOf: (id: string) => string | undefined) {
  const adding = new Set(changed.filter(c => c.change === 'added' || c.change === 'untracked').map(c => c.path)),
    byBoards = new Map<string, number>();
  for (const p of notes.tooBig) {
    if (!adding.has(tooBigFile(p.name))) continue;
    const on = quoted(p.boards.flatMap(id => nameOf(id) ?? []));
    byBoards.set(on, (byBoards.get(on) ?? 0) + 1);
  }
  return [...byBoards].map(([on, n]) => {
    const where = on ? ` on ${on}` : '';
    return n === 1
      ? `A picture${where} is over ${REPO_PICTURE_MAX_WORDS}, so it stays on this computer and isn’t pushed.`
      : `${n} pictures${where} are over ${REPO_PICTURE_MAX_WORDS}, so they stay on this computer and aren’t pushed.`;
  });
}
