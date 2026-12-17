import type { KeptAside } from '../../shared/ops.ts';
import { say } from '../myra/say.ts';
import { KEPT_BOARDS } from '../repo/keptWords.ts';

const TOLD = 'fenmyr:keptAsideTold';
// a name is only unique within its folder
const keyOf = (f: KeptAside) => `${f.kind}:${f.name}`;

function told(): string[] {
  try {
    const j: unknown = JSON.parse(localStorage.getItem(TOLD) || '[]');
    return Array.isArray(j) ? j.filter(s => typeof s === 'string') : [];
  } catch (_e) {
    return [];
  }
}

// what the person needs to know of one file: which part of their work it was, and where it went
function wordsFor(f: KeptAside) {
  switch (f.kind) {
    case 'board':
      return "A board file couldn't be read, so it was kept aside in the boards folder.";
    case 'template':
      return "A template file couldn't be read, so it was kept aside in the templates folder.";
    case 'folders':
      return "The library's folders couldn't be read, so the file was kept aside.";
    case 'vaults':
      return "The vault list couldn't be read, so the file was kept aside.";
    case 'repoBoards':
      return KEPT_BOARDS;
    default: {
      const unreachable: never = f;
      return unreachable;
    }
  }
}

const wordsForAll = (fresh: KeptAside[]) => {
  const [only] = fresh;
  const many = `${fresh.length} files couldn't be read, so they were kept aside.`;
  return fresh.length === 1 && only ? wordsFor(only) : many;
};

// Once, for the files kept aside since the last time they were told of any: set aside in silence, a board is just gone
// from the library.
export async function tellKeptAside() {
  const files = await Fenmyr.keptAside().catch((): KeptAside[] => []);
  const before = told();
  const fresh = files.filter(f => !before.includes(keyOf(f)));
  if (!fresh.length) return;
  try {
    localStorage.setItem(TOLD, JSON.stringify([...before, ...fresh.map(keyOf)]));
    // ignores on purpose: storage can be blocked or full; the person is told again next time
  } catch (_e) {}
  const [only] = fresh,
    folder = only?.kind === 'repoBoards' && fresh.length === 1 ? only.path : undefined;
  say(wordsForAll(fresh), 0, [
    { label: 'Show folder', run: () => Fenmyr.reveal(folder) },
    { label: 'Dismiss', quiet: true, run: () => {} },
  ]);
}
