import { clamp } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { closeHome, homeAt } from '../library/home.ts';
import { ask } from '../myra/chat.ts';
import { setChatText } from '../myra/chatInput.ts';
import { chatOpen, myraOpen } from '../myra/chatWindow.ts';
import { goos, hopMyra } from '../myra/goos.ts';
import { say } from '../myra/say.ts';
import { settings } from '../settings/settings.ts';
import {
  aimOf,
  type Counts,
  counterOf,
  nextShown,
  shownSteps,
  type TourContext,
  type TourStep,
  textOf,
} from './tourPlan.ts';
import { TOUR } from './tourSteps.ts';

// Everything one run of the tour needs. Made by startTour and dropped by endTour, so nothing is left running between tours.
type Run = {
  table: readonly TourStep[];
  shown: number[];
  at: number;
  // the counts a try-it started from; null while its ready gate is closed
  from: Counts | null;
  // the try-it is done and the tour is about to move on
  nice: boolean;
  poll: ReturnType<typeof setInterval>;
};
let run: Run | null = null;

/** Seen means it has a box and checkVisibility says so, so panels hidden with Ctrl+\ count as gone. */
const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
};
const visibleEl = (sel: string) => [...document.querySelectorAll(sel)].find(seen) ?? null;
const visible = (sel: string) => visibleEl(sel) !== null;

const context = (): TourContext => ({ canThink: true, proto: session.board.kind === 'prototype' });

const counts = (): Counts => ({
  cards: session.board.cards.length,
  tray: session.board.tray.length,
  screens: session.board.cards.filter(c => c.type === 'screen').length,
  trayShown: [...document.querySelectorAll('#trayList .tray-item')].filter(seen).length,
});

export function startTour() {
  if (run) endTour();
  if (homeAt) closeHome();
  if (chatOpen()) myraOpen(false);
  $('mBubble').classList.remove('on');
  $('coach').classList.add('on');
  run = { table: TOUR, shown: [], at: -1, from: null, nice: false, poll: setInterval(tick, 250) };
  step(1);
}

function endTour() {
  if (!run) return;
  clearInterval(run.poll);
  run = null;
  $('coach').classList.remove('on');
}

/** Moves to the next step that shows (dir 1), or the one before (dir -1). Past the last one the tour ends. */
function step(dir: 1 | -1) {
  if (!run) return;
  run.shown = shownSteps(run.table, context(), visible);
  const to = nextShown(run.shown, run.at, dir);
  if (to === undefined) {
    if (dir === 1) finish();
    return;
  }
  show(to);
}

function show(i: number) {
  if (!run) return;
  const st = run.table[i];
  if (!st) return;
  const c = context();
  run.at = i;
  run.nice = false;
  $('coachStep').textContent = counterOf(run.shown, i);
  $('coachText').textContent = textOf(st, c);
  $('coachTry').textContent = st.try?.text ?? '';
  $('coachTry').classList.remove('yay');
  $('coachNext').textContent = i === run.shown.at(-1) ? 'Done ✦' : 'Continue';
  const now = counts(),
    ready = !!st.try && (!st.try.ready || st.try.ready(now, c));
  run.from = ready ? now : null;
  $('coachTry').style.display = ready ? '' : 'none';
  placeCoach();
  goos[6]?.hop();
}

// Each quarter second while the tour runs: the try-it's ready gate, and whether it is done.
function tick() {
  if (!run || run.nice) return;
  const r = run,
    at = r.at,
    st = r.table[at];
  if (!st?.try) return;
  const c = context(),
    now = counts();
  if (r.from && st.try.done(r.from, now)) {
    r.nice = true;
    $('coachTry').textContent = 'Nice! ✦';
    $('coachTry').classList.add('yay');
    $('coachTry').style.display = '';
    hopMyra();
    setTimeout(() => run === r && r.at === at && step(1), 1200);
    return;
  }
  const ready = !st.try.ready || st.try.ready(now, c);
  // a gate that opens starts the counts again, so what happened while it was closed doesn't count
  if (ready && !r.from) r.from = now;
  if (!ready) r.from = null;
  $('coachTry').style.display = ready ? '' : 'none';
}

function finish() {
  endTour();
  say(`You're ready${settings.name ? `, ${settings.name}` : ''}! Click me whenever you want help ✦`, 0, [
    {
      label: 'Brainstorm with me',
      cls: 'next',
      run: () => ask('Help me brainstorm a new project. Ask me one question to start.'),
    },
    {
      label: 'Build me a landing page',
      cls: 'next',
      run: () => {
        myraOpen(true);
        setChatText('Build me a landing page for ');
        $('mcInput').focus();
      },
    },
  ]);
}

function placeCoach() {
  if (!run) return;
  const st = run.table[run.at];
  if (!st) return;
  const aim = aimOf(st, context(), visible),
    t = aim.kind === 'ring' ? visibleEl(aim.sel) : null,
    card = $('coachCard'),
    ring = $('coachRing');
  const r = t ? t.getBoundingClientRect() : null,
    cw = card.offsetWidth,
    ch = card.offsetHeight,
    W = innerWidth,
    H = innerHeight;
  ring.style.display = r ? '' : 'none';
  $('coach').classList.toggle('dim', !r);
  let x = (W - cw) / 2,
    y = (H - ch) / 2;
  if (r) {
    Object.assign(ring.style, {
      left: `${r.left - 8}px`,
      top: `${r.top - 8}px`,
      width: `${r.width + 16}px`,
      height: `${r.height + 16}px`,
    });
    if (st.prefer === 'top') {
      x = r.left + r.width / 2 - cw / 2;
      y = r.top - ch - 26;
    } else if (st.prefer === 'left') {
      x = r.left - cw - 26;
      y = r.top + Math.min(r.height, 300) / 2 - ch / 2;
    } else if (st.prefer === 'right') {
      x = r.right + 26;
      y = r.top + Math.min(r.height, 300) / 2 - ch / 2;
    }
  }
  card.style.left = `${clamp(x, 16, W - cw - 16)}px`;
  card.style.top = `${clamp(y, 16, H - ch - 16)}px`;
}

/** Enter goes on and Esc ends the tour, unless the key is for a text field or the capture box. */
export function tourKeys(e: KeyboardEvent) {
  if (
    !run ||
    session.editing ||
    document.activeElement?.closest?.('input, textarea, [contenteditable="true"]') ||
    $('capture').classList.contains('on')
  )
    return false;
  if (e.key === 'Enter') {
    e.preventDefault();
    $('coachNext').click();
    return true;
  }
  if (e.key === 'Escape') {
    endTour();
    return true;
  }
  return false;
}

export function initTour() {
  addEventListener('resize', placeCoach);
  $('coachNext').onclick = () => step(1);
  $('coachSkip').onclick = endTour;
  $('coachCard').addEventListener('pointerdown', e => e.stopPropagation());
}
