import type { LocalServer } from '../../shared/ops.ts';
import { messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { lookForLocal } from '../myra/status.ts';
import { elementById } from '../ui/dom.ts';

// Settings → Myra → Local models: where the Ollama server is, and whether it answers.

const field = () => elementById('localAddress', HTMLInputElement);
const say = (words: string) => {
  $('localSays').textContent = words;
};

// what the field goes back to when an address is refused or the typing is given up
let address = '';
// a later question's answer is the one that shows, however late an earlier one comes
let asked = 0;

function stands({ answers, models }: LocalServer) {
  if (!answers) return 'Not answering';
  if (!models) return 'Answering · no models yet';
  return `Answering · ${models} model${models === 1 ? '' : 's'}`;
}

async function show(answer: Promise<LocalServer>, typing: boolean) {
  const mine = ++asked,
    fill = () => {
      if (!typing || document.activeElement !== field()) field().value = address;
    };
  try {
    const now = await answer;
    if (mine !== asked) return;
    address = now.address;
    fill();
    $('localUsual').hidden = address === field().placeholder;
    say(stands(now));
  } catch (e) {
    if (mine !== asked) return;
    fill();
    say(messageOf(e));
  }
}

const look = () => show(Fenmyr.localServer(), true);

async function set(to: string) {
  say('Checking…');
  await show(Fenmyr.localServerSet(to), false);
  // her status line says whether the server of a chosen local model is there
  void lookForLocal();
}

export function initLocalServer() {
  if (!Fenmyr.native) return;
  const at = field();
  at.onchange = () => void set(at.value);
  // typing an address triggers no shortcut; Enter leaves the field, which saves it, and Esc closes Settings without
  at.onkeydown = e => {
    if (e.key === 'Escape') at.value = address;
    else e.stopPropagation();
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
