import { messageOf } from '../core/base.ts';
import { setChatText } from '../myra/chatInput.ts';
import { say } from '../myra/say.ts';
import { repoChanged } from '../repo/gitbar.ts';
import { textField } from '../ui/dom.ts';
import { whenChecks } from './checks.ts';

// What the person found wrong as they checked a process, put in Myra's chat for them to finish and send, as a request she
// builds from: a reading of the board they said is not right, before Simulate ran it, for them to say what it should be, or
// one of their own cases that didn't go as they expect. In their words, after what they had typed, with her line. Nothing is
// sent for them. A list once it is kept shows in the git bar, and one that couldn't be is said.
function put(text: string, line: string) {
  const field = textField('mcInput'),
    gap = field.value === '' || field.value.endsWith(' ') ? '' : ' ';
  setChatText(`${field.value}${gap}${text}`);
  field.focus();
  say(line, 6000);
}

export function initChecks() {
  whenChecks({
    wrong: words =>
      put(
        `This reading of the board isn’t right: ‘${words}’ It should be `,
        'Tell me what it should be, and I’ll change it in the next build.',
      ),
    caseWrong: note => put(note, 'Send it, and I’ll look again at how I read the cards this case passes.'),
    kept: root => void repoChanged(root),
    failed: e => say(messageOf(e), 6000),
  });
}
