// Alt+D (⌥D) switches the theme from the keyboard: Light, Dark, Follow Caelestia and back to Light, or Light and Dark where
// Follow Caelestia isn't on offer. It presses the real controls in Settings, the Theme row and the Follow Caelestia switch, so
// the rows, <body>, the scheme and the saved settings all follow as they do for a click, and says which it landed on. From Match
// my system the first press goes to the mode that isn't showing. By code, as Option+D types ∂.
import { $ } from '../core/dom.ts';
import { appState } from '../core/state.ts';
import { SHORTCUTS } from '../input/keymap.ts';
import { say } from '../myra/say.ts';
import { clickIn, closestTo, isTyping } from '../ui/dom.ts';
import { following } from './colors.ts';
import { settings } from './settings.ts';

type Step = 'light' | 'dark' | 'follow';
const NAMES: Record<Step, string> = { light: 'Light', dark: 'Dark', follow: 'Follow Caelestia' };
const SWITCH = '[data-set="caelestia"]';

// the step after the one in use. Follow Caelestia is a step only when this computer has a scheme to follow, which is when
// its row in Settings is shown
function nextStep(): Step {
  if (following()) return 'light';
  if (settings.theme === 'light') return 'dark';
  if (settings.theme === 'dark') return appState.cae ? 'follow' : 'light';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark';
}

/** Puts the key beside the Theme row's name in Settings, as the keymap spells it, and listens for it. */
export function initThemeKey() {
  $('themeKey').textContent = SHORTCUTS.find(s => s.id === 'theme')?.keys ?? '';
  addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== 'KeyD') return;
    // the board's keys are quiet while typing, in quick capture and in setup, which have their own. Home has no board to
    // keep quiet for: the theme is the app's, and the controls and Myra's line work there as on a board
    if (isTyping(e.target) || closestTo(e.target, 'select')) return;
    if ($('capture').classList.contains('on') || $('onboard').classList.contains('on')) return;
    e.preventDefault();
    const step = nextStep(),
      panel = $('settings');
    if (step === 'follow') clickIn(panel, SWITCH);
    else {
      if (following()) clickIn(panel, SWITCH);
      clickIn(panel, `[data-seg="theme"] [data-v="${step}"]`);
    }
    say(`Theme: ${NAMES[step]}`, 2500);
  });
}
