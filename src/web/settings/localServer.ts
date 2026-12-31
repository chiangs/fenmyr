import type { LocalServer } from '../../shared/ops.ts';
import { messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { lookForLocal } from '../myra/status.ts';
import { elementById } from '../ui/dom.ts';

// Settings → Myra → Local models: where the Ollama server is, and whether it answers.

const field = () => elementById('localAddress', HTMLInputElement);
// said again only when it changes, or a screen reader reads the same words out at each return to the window
const say = (words: string) => {
  if ($('localSays').textContent !== words) $('localSays').textContent = words;
};

// what the field goes back to when an address is refused or the typing is given up
let address = '';
// the person has typed in the field since it was last filled or saved, so no answer writes over it
let typed = false;
// a later question's answer is the one that shows, however late an earlier one comes
let asked = 0;
let saving = 0;

function stands({ answers, models }: LocalServer) {
  if (!answers) return 'Not answering';
  if (!models) return 'Answering · no models yet';
  return `Answering · ${models} model${models === 1 ? '' : 's'}`;
}

const fill = () => {
  if (!typed) field().value = address;
};

async function show(answer: Promise<LocalServer>) {
  const mine = ++asked;
  try {
    const now = await answer;
    if (mine !== asked) return;
    address = now.address;
    $('localUsual').hidden = address === field().placeholder;
    say(stands(now));
  } catch (e) {
    if (mine !== asked) return;
    say(messageOf(e));
  }
  fill();
}

// a save under way asks the server too, and its answer may be a refusal that has to be read
const look = () => (saving ? undefined : show(Fenmyr.localServer()));

async function set(to: string) {
  typed = false;
  say('Checking…');
  saving++;
  await show(Fenmyr.localServerSet(to));
  saving--;
  // her status line says whether the server of a chosen local model is there
  void lookForLocal();
}

export function initLocalServer() {
  if (!Fenmyr.native) return;
  const at = field();
  at.oninput = () => {
    typed = true;
  };
  // Leaving the field saves what was typed. A window that loses focus blurs it too, but keeps it the active element, and
  // the person may be off to look up the port. The change event can't be used, since it is spent on that first blur.
  at.onblur = () => {
    if (typed && document.activeElement !== at) void set(at.value);
  };
  // Esc closes Settings without saving. The other keys stay here, since quick capture and Hide panels answer theirs while
  // someone types too, and Enter leaves the field.
  at.onkeydown = e => {
    if (e.key === 'Escape') {
      typed = false;
      fill();
      return;
    }
    e.stopPropagation();
    if (e.key === 'Enter') at.blur();
  };
  $('localUsual').onclick = () => {
    at.focus();
    void set('');
  };
  const section = at.closest('section'),
    panel = $('settings');
  if (!section) return;
  // the server is asked each time the section shows, however Settings was opened, and when the person comes back from
  // starting it; a closed Settings is only unseen, so its class says it is closed and not its size
  let shows = false;
  const changed = new MutationObserver(() => {
    const before = shows;
    shows = panel.classList.contains('on') && !section.classList.contains('tab-off');
    if (shows && !before) void look();
  });
  for (const el of [panel, section]) changed.observe(el, { attributeFilter: ['class'] });
  addEventListener('focus', () => {
    if (shows) void look();
  });
}
