import { messageOf } from '../core/base.ts';
import { setChatText } from '../myra/chatInput.ts';
import { say } from '../myra/say.ts';
import { repoChanged } from '../repo/gitbar.ts';
import { textField } from '../ui/dom.ts';
import { whenReadBack } from './readBack.ts';

// A reading of a process's board that the person said is not right, before Simulate ran it, put in Myra's chat for them to
// say what it should be and send, as a request she builds from: in their words, after what they had typed, with her line
// that she will change it. Nothing is sent for them. A yes once it is kept shows in the git bar, and one that couldn't be is
// said.
function notRight(words: string) {
  const field = textField('mcInput'),
    gap = field.value === '' || field.value.endsWith(' ') ? '' : ' ';
  setChatText(`${field.value}${gap}This reading of the board isn’t right: ‘${words}’ It should be `);
  field.focus();
  say('Tell me what it should be, and I’ll change it in the next build.', 6000);
}

export function initReadBack() {
  whenReadBack({
    wrong: notRight,
    kept: root => void repoChanged(root),
    failed: e => say(messageOf(e), 6000),
  });
}
