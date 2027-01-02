import { toWorld } from '../canvas/handles.ts';
import { overTray } from '../canvas/pointerKit.ts';
import { renderTray, takeFromTray } from '../canvas/tray.ts';
import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { homeAt } from '../library/home.ts';
import { onBoard } from '../ui/cover.ts';
import { closestTo } from '../ui/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';
import { openVaultPicker } from '../vault/ask.ts';

// ---------- the tray: drag ideas out onto the board ----------
// Unsorted collapses to its title with its – button, like the other widgets, and remembers it
const trayMin = (min: boolean) => {
  $('tray').classList.toggle('closed', min);
  $('trayMin').textContent = min ? '+' : '–';
  $('trayMin').ariaLabel = $('trayMin').dataset.tip = min ? 'Open' : 'Minimise';
  try {
    localStorage.setItem('fenmyr:trayMin', min ? '1' : '');
    // ignores on purpose: storage can be blocked or full; the tray opens as it was at the next start
  } catch (_e) {}
};
export function initTray() {
  try {
    trayMin(!!localStorage.getItem('fenmyr:trayMin'));
    // ignores on purpose: storage can be blocked; the tray starts open
  } catch (_e) {}

  $('trayMin').onclick = e => {
    e.stopPropagation();
    trayMin(!$('tray').classList.contains('closed'));
  };

  $('trayList').addEventListener('pointerdown', e => {
    const it = closestTo(e.target, '.tray-item', HTMLElement);
    if (!it) return;
    e.preventDefault();
    const c = session.board.tray.find(x => x.id === it.dataset.id),
      ghost = it.cloneNode(true);
    if (!c || !(ghost instanceof HTMLElement)) return;
    Object.assign(ghost.style, {
      position: 'fixed',
      width: `${it.offsetWidth}px`,
      pointerEvents: 'none',
      zIndex: '99',
      left: `${e.clientX - 40}px`,
      top: `${e.clientY - 20}px`,
      rotate: '-3deg',
    });
    document.body.appendChild(ghost);
    it.style.opacity = '0.3';
    // a drag the system takes back puts nothing on the board: where it ended is not a place anyone chose
    dragLoop(e, {
      move: ev => {
        ghost.style.left = `${ev.clientX - 40}px`;
        ghost.style.top = `${ev.clientY - 20}px`;
      },
      end: (how, ev) => {
        ghost.remove();
        it.style.opacity = '';
        if (how === 'released' && !overTray(ev) && !closestTo(ev.target, '.side, .box')) {
          const w = toWorld(ev.clientX, ev.clientY);
          takeFromTray(c, { x: w.x - c.w / 2, y: w.y - 20 });
          renderTray();
        }
      },
    });
  });

  // no system beep: keys pressed on the board (not while typing) are Myra's own, so tell the system they were handled.
  // Otherwise Delete, Escape, arrows and the letter shortcuts fall through to the window, and macOS beeps.
  // Alt+N: a note from a vault (the letter shortcuts below ignore Alt)
  onBoard('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== 'KeyN' || homeAt || !Fenmyr.native) return;
    if (
      closestTo(e.target, 'input, textarea, select, [contenteditable="true"]') ||
      document.getElementById('vaultPick')
    )
      return;
    // the tool says why it is inactive in its tooltip, so its key stays quiet and is not swallowed
    if ($('tools').querySelector('[data-add="vnote"]')?.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    void openVaultPicker();
  });

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || closestTo(e.target, 'input, textarea, select, [contenteditable="true"]'))
      return;
    if (e.key === ' ' && closestTo(e.target, 'button, a, [role="button"]')) return; // Space still presses a focused button
    if (
      /^(Backspace|Delete|Escape|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/.test(e.key) ||
      e.key.length === 1
    )
      e.preventDefault();
  });
}
