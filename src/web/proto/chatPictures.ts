import { selectOnly } from '../canvas/selection.ts';
import { addImages } from '../cards/spotify.ts';
import { $ } from '../core/dom.ts';
import { session, stillOn } from '../core/state.ts';
import { say } from '../myra/say.ts';

// On a prototype board, pictures pasted or dropped into Myra's chat go on the board, selected, so she can use them as
// context for what she builds.
const onPrototype = () => document.body.classList.contains('proto');

async function take(files: FileList | undefined | null, e: Event) {
  const imgs = [...(files ?? [])].filter(f => f.type.startsWith('image/'));
  if (!onPrototype() || !imgs.length) return;
  e.preventDefault();
  e.stopPropagation();
  const boardId = session.board.id;
  const made = await addImages(imgs, null);
  // a board opened while they were read: those read after went to the prototype's Unsorted, and none is selected here
  if (!stillOn(boardId)) return;
  selectOnly(made.map(c => c.id));
  const them = imgs.length === 1 ? 'it' : 'them';
  say(`I put ${them} on the board and selected ${them}, so I'll use ${them} when I build ✦`, 6000);
}

export function initChatPictures() {
  const chat = $('mChat');
  chat.addEventListener('paste', e => take(e.clipboardData?.files, e));
  chat.addEventListener('dragover', e => {
    if (onPrototype() && e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  chat.addEventListener('drop', e => take(e.dataTransfer?.files, e));
}
