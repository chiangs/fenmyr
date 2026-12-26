import { esc } from '../ui/dom.ts';
import type { Kind, Thing } from './rowMenu.ts';

// the question before a delete: the same for a board, a folder and a project; only what is inside it differs
// `code` says what happens to the code of the prototypes in it, when it has any, and to a linked project's repo
// push: some of a linked project's work isn't on GitHub yet, so it can be pushed first
export function confirmDelete(kind: Kind, obj: Thing, n: number, code: string, push = false) {
  const canvases = n > 2 ? 'es' : '',
    boards = n === 1 ? '' : 's',
    inside =
      kind === 'board'
        ? n > 1
          ? ` and the ${n - 1} canvas${canvases} inside it`
          : ''
        : n
          ? ` and the ${n} board${boards} inside it`
          : '',
    name = esc(obj.name),
    question = `Delete “${name}”${inside}?`,
    label = `Delete “${name}”`,
    after = esc(code || 'This can’t be undone.'),
    first = push ? '<button data-m="push">Push first</button>' : '';
  return `<p class="rm-q">${question}</p><p class="rm-sub">${after}</p><div><button data-m="yes" class="danger solid" data-tip="${label}"><span>${label}</span></button>${first}<button data-m="no">Cancel</button></div>`;
}
