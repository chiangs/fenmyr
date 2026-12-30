// Alt+F (⌥F) puts the matte finish on or takes it off, by pressing its switch in Settings, Appearance, Look, and says which. By code, as
// Option+F types ƒ.
import { $ } from '../core/dom.ts';
import { SHORTCUTS } from '../input/keymap.ts';
import { say } from '../myra/say.ts';
import { clickIn, closestTo, isTyping } from '../ui/dom.ts';
import { settings } from './settings.ts';

/** Puts the key beside the row's name in Settings, as the keymap spells it, and listens for it. */
export function initMatteKey() {
  $('matteKey').textContent = SHORTCUTS.find(s => s.id === 'matte')?.keys ?? '';
  addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== 'KeyF') return;
    // quiet where the theme's key is (themeKey.ts): while typing, in quick capture and in setup
    if (isTyping(e.target) || closestTo(e.target, 'select')) return;
    if ($('capture').classList.contains('on') || $('onboard').classList.contains('on')) return;
    e.preventDefault();
    if ($('matteRow').hidden) {
      say('Matte finish needs raised panels', 3000);
      return;
    }
    clickIn($('matteRow'), '[data-set="matte"]');
    say(settings.matte ? 'Finish: Matte' : 'Finish: Smooth', 2500);
  });
}
