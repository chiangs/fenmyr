// A shared tooltip in the board list, which scrolls and would cut it off, is fixed to the window instead, placed from its
// control's box when the control is pointed at or focused. It starts at the control's left edge, below it, as
// data-tip-at="below-start" places the others.
import { $ } from '../core/dom.ts';
import { closestTo } from './dom.ts';

function place(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  el.style.setProperty('--tip-top', `${r.bottom + 8}px`);
  el.style.setProperty('--tip-left', `${r.left}px`);
}

export function initFixedTips() {
  for (const type of ['pointerover', 'focusin'])
    $('boards').addEventListener(type, e => {
      const el = closestTo(e.target, '[data-tip]', HTMLElement);
      if (el) place(el);
    });
}
