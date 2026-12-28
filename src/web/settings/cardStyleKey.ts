// Alt+S (⌥S) switches the card style from the keyboard: Flat, Raised, Splash and back to Flat. It presses the next option of the Card
// style row in Settings, so the row, the class on <body> and the saved choice all follow as they do for a click, and says the style it
// landed on. In Clear and Lantern, which have no Card style, it changes nothing and says so. By code, as Option+S types ß.
import { $ } from '../core/dom.ts';
import { homeAt } from '../library/home.ts';
import { say } from '../myra/say.ts';
import { clickIn, closestTo, isTyping } from '../ui/dom.ts';
import { CARD_STYLE_NAMES } from './cardStyleChoice.ts';
import { CARD_STYLES, settings } from './settings.ts';

export function initCardStyleKey() {
  addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== 'KeyS') return;
    // the board's keys are quiet while typing, at Home, in quick capture and in setup, which have their own
    if (isTyping(e.target) || closestTo(e.target, 'select') || homeAt) return;
    if ($('capture').classList.contains('on') || $('onboard').classList.contains('on')) return;
    e.preventDefault();
    if ($('cardStyleRow').hidden) {
      say('Card style needs a raised look', 3000);
      return;
    }
    const next = CARD_STYLES[(CARD_STYLES.indexOf(settings.cardStyle) + 1) % CARD_STYLES.length] ?? CARD_STYLES[0];
    clickIn($('cardStyleSeg'), `[data-v="${next}"]`);
    say(`Cards: ${CARD_STYLE_NAMES[next]}`, 2500);
  });
}
