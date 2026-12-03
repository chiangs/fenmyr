import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { closeHome, homeAt } from '../library/home.ts';
import { canThink } from '../myra/canThink.ts';
import { ask, GUIDE, tidyNotes } from '../myra/chat.ts';
import { setChatText } from '../myra/chatInput.ts';
import { chatOpen, myraOpen } from '../myra/chatWindow.ts';
import { goos, hopMyra } from '../myra/goos.ts';
import type { SayAction } from '../myra/say.ts';
import { say } from '../myra/say.ts';
import { slash } from '../myra/slash.ts';
import { settings } from '../settings/settings.ts';
import { isTyping } from '../ui/dom.ts';
import {
  aimOf,
  type Box,
  type Counts,
  counterOf,
  nextShown,
  placeCard,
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
  // what the ring is on, and where it was put, so a move or a change of target places it again
  ringed: Element | null;
  ringAt: Box | null;
  // watches the ringed element and its panel, so the ring follows a panel that grows, shrinks or is minimised
  watch: ResizeObserver;
  // where focus was when the tour started, given back when it ends
  back: HTMLElement | null;
};
let run: Run | null = null;

/** Seen means it has a box and checkVisibility says so, so panels hidden with Ctrl+\ count as gone. */
const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
};
const visibleEl = (sel: string) => [...document.querySelectorAll(sel)].find(seen) ?? null;
const visible = (sel: string) => visibleEl(sel) !== null;

const context = (): TourContext => ({ canThink: canThink(), proto: session.board.kind === 'prototype' });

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
  run = {
    table: TOUR,
    shown: [],
    at: -1,
    from: null,
    nice: false,
    poll: setInterval(tick, 250),
    ringed: null,
    ringAt: null,
    watch: new ResizeObserver(() => placeCoach()),
    back:
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null,
  };
  addEventListener('resize', placeCoach);
  step(1);
}

function endTour() {
  if (!run) return;
  clearInterval(run.poll);
  run.watch.disconnect();
  removeEventListener('resize', placeCoach);
  const back = run.back;
  run = null;
  $('coach').classList.remove('on');
  // back to where it was, unless that has gone from sight (such as setup's Show me around), so it isn't left on the card
  if (back?.isConnected && back.checkVisibility()) back.focus({ preventScroll: true });
  else if (document.activeElement instanceof HTMLElement && $('coach').contains(document.activeElement))
    document.activeElement.blur();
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
  $('coachCard').dataset.step = st.id;
  $('coachStep').textContent = counterOf(run.shown, i);
  $('coachText').textContent = textOf(st, c);
  $('coachTry').textContent = st.try?.text ?? '';
  $('coachTry').classList.remove('yay');
  $('coachNext').textContent = i === run.shown.at(-1) ? 'Done ✦' : 'Continue';
  $('coachBack').hidden = i === run.shown[0];
  const now = counts(),
    ready = !!st.try && (!st.try.ready || st.try.ready(now, c));
  run.from = ready ? now : null;
  $('coachTry').style.display = ready ? '' : 'none';
  placeCoach();
  // the keyboard is on Continue, unless a try-it left you typing, such as in the note you just made
  if (!session.editing && !isTyping(document.activeElement)) $('coachNext').focus({ preventScroll: true });
  goos[6]?.hop();
}

// Each quarter second while the tour runs: the try-it's ready gate, and whether it is done.
function tick() {
  if (!run || run.nice) return;
  const r = run,
    at = r.at,
    st = r.table[at];
  if (!st) return;
  const c = context(),
    aim = aimOf(st, c, visible);
  // the target went (a panel hidden, a tool switched off) and no fallback is seen: on to the next step that shows
  if (aim.kind === 'skip') return step(1);
  const shown = shownSteps(r.table, c, visible);
  if (shown.join() !== r.shown.join()) {
    r.shown = shown;
    $('coachStep').textContent = counterOf(shown, at);
    $('coachNext').textContent = at === shown.at(-1) ? 'Done ✦' : 'Continue';
  }
  placeCoach();
  if (!st.try) return;
  const now = counts();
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

// Her offers at the end: with thinking, two that need it; without, three that work without it, and the way to
// connect Claude Code when that is what's missing.
function finish() {
  endTour();
  const fill = (words: string) => () => {
    myraOpen(true);
    setChatText(words);
    $('mcInput').focus();
  };
  const offers: SayAction[] = canThink()
    ? [
        {
          label: 'Brainstorm with me',
          cls: 'next',
          run: () => ask('Help me brainstorm a new project. Ask me one question to start.'),
        },
        { label: 'Build me a landing page', cls: 'next', run: fill('Build me a landing page for ') },
      ]
    : [
        {
          label: 'Tidy my notes',
          cls: 'next',
          run: () => {
            const n = tidyNotes();
            say(n ? `Lined ${n} notes up in tidy rows ✦` : 'No loose notes to tidy ✦');
          },
        },
        { label: 'What can you do?', cls: 'next', run: () => slash('/help') },
        { label: 'Add a template', cls: 'next', run: fill('/template ') },
        ...(settings.ai ? [{ label: 'Show me how to connect', run: () => Fenmyr.openURL(GUIDE) }] : []),
      ];
  say(`You're ready${settings.name ? `, ${settings.name}` : ''}! Click me whenever you want help ✦`, 0, offers);
}

// Rings the step's target (or its fallback) and puts the card beside it. Only writes when something moved.
function placeCoach() {
  if (!run) return;
  const st = run.table[run.at];
  if (!st) return;
  const aim = aimOf(st, context(), visible),
    t = aim.kind === 'ring' ? visibleEl(aim.sel) : null,
    card = $('coachCard'),
    ring = $('coachRing');
  if (t !== run.ringed) {
    run.ringed = t;
    run.watch.disconnect();
    if (t) {
      run.watch.observe(t);
      const panel = t.closest('#tools, #tray, .box, aside');
      if (panel && panel !== t) run.watch.observe(panel);
    }
  }
  const r = t?.getBoundingClientRect(),
    box = r ? { left: r.left - 8, top: r.top - 8, width: r.width + 16, height: r.height + 16 } : null,
    same = (a: Box | null, b: Box | null) =>
      a === b || (!!a && !!b && (['left', 'top', 'width', 'height'] as const).every(k => Math.abs(a[k] - b[k]) < 0.5));
  const p = placeCard(box, { w: card.offsetWidth, h: card.offsetHeight }, { w: innerWidth, h: innerHeight }, st.prefer),
    left = `${p.x}px`,
    top = `${p.y}px`;
  ring.hidden = !box;
  $('coach').classList.toggle('dim', !box);
  if (!same(box, run.ringAt) || card.style.left !== left || card.style.top !== top) {
    run.ringAt = box;
    if (box)
      Object.assign(ring.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
    card.style.left = left;
    card.style.top = top;
  }
}

/** Enter and → go on, ← goes back and Esc ends the tour, unless the key is for a text field or the capture box. */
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
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    step(e.key === 'ArrowRight' ? 1 : -1);
    return true;
  }
  return false;
}

export function initTour() {
  $('coachNext').onclick = () => step(1);
  $('coachBack').onclick = () => step(-1);
  $('coachSkip').onclick = endTour;
  $('coachCard').addEventListener('pointerdown', e => e.stopPropagation());
}
