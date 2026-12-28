import { NO_LINKING } from '../../shared/linkOff.ts';
import { child } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';

/** The Repo… dialog where linking is off: why, and a way out. `title` is markup. */
export function showLinkingOff(title: string) {
  const d = showDialog(`<div class="tdlg rl" role="dialog" aria-modal="true" aria-label="${title}">
    <h3>${title}</h3>
    <div class="rl-body">
      <p class="set-note">${NO_LINKING}</p>
      <div class="tdlg-btns"><button class="set-btn hot">Close</button></div>
    </div>
  </div>`);
  const close = child(d, '.set-btn');
  d.onclick = e => {
    if (e.target === d || e.target === close) d.remove();
  };
  d.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') d.remove();
  };
  close.focus();
}
