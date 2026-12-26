import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { closeHome, homeAt } from '../library/home.ts';
import { whenOpened } from '../library/openBoard.ts';
import { canThink, whatMyraLacks } from '../myra/canThink.ts';
import { ask } from '../myra/chat.ts';
import { setChatText } from '../myra/chatInput.ts';
import { chatOpen, myraOpen } from '../myra/chatWindow.ts';
import { goos, hopMyra } from '../myra/goos.ts';
import { say } from '../myra/say.ts';
import type { Foldable } from '../proto/fit.ts';
import { openForAWhile } from '../proto/layout.ts';
import { protoTourFor } from '../proto/tourSteps.ts';
import { openSettingsAt } from '../settings/colors.ts';
import { settings } from '../settings/settings.ts';
import { onAway } from '../ui/away.ts';
import { isTyping } from '../ui/dom.ts';
import { onboardingOver, tourEndOffers } from './afterOnboarding.ts';
import { drawActs, firstRow, listKeys, type Way } from './coachCard.ts';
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
  wordsOf,
} from './tourPlan.ts';
import { TOUR } from './tourSteps.ts';

// Everything one run of the tour needs. Made by startTour and dropped by endTour, so nothing is left running between tours.
type Run = {
  table: readonly TourStep[];
  way: Way;
  // the board it was started on
  board: string;
  shown: number[];
  at: number;
  // the counts a try-it started from; null while its ready gate is closed
  from: Counts | null;
  // the try-it is done and the tour is about to move on
  nice: boolean;
  poll: ReturnType<typeof setInterval>;
  // where the ring was put, so the quarter-second check rewrites it only when its target moved
  ringAt: Box | null;
  // where focus was when the tour started, given back when it ends
  back: HTMLElement | null;
  hold: Hold | null;
};
// The column the steps now showing need open. It stays open from one such step to the next.
type Hold = { column: Foldable; refold: () => void };
let run: Run | null = null;
// the core tour is a way out of first-run onboarding; a prototype board's own tour isn't, so it ends with no offers
const isCore = (r: Run) => r.table === TOUR;

/** Seen means it has a box in the window and checkVisibility says so, so panels hidden with Ctrl+\ count as gone, and
 *  so does a card scrolled out of view. */
const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.right > 0 &&
    r.bottom > 0 &&
    r.left < innerWidth &&
    r.top < innerHeight &&
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  );
};
const visibleEl = (sel: string) => [...document.querySelectorAll(sel)].find(seen) ?? null;
const visible = (sel: string) => visibleEl(sel) !== null;

const context = (): TourContext => {
  const b = session.board,
    proto = b.kind === 'prototype';
  return { lacks: whatMyraLacks(), proto, controls: proto && b.proto.kind !== 'process' && b.proto.stack === 'react' };
};

const counts = (): Counts => ({
  cards: session.board.cards.length,
  wires: session.board.wires.length,
  tray: session.board.tray.length,
  chat: chatOpen(),
});

/** The tour that fits the open board: a prototype board's own, by what it makes, else the core tour. For /tour and Take
 *  the tour ✦. */
export function startTourHere() {
  const b = session.board;
  startTour(b?.kind === 'prototype' ? protoTourFor(b.proto.kind) : TOUR);
}

export function startTour(table: readonly TourStep[], way: Way = { kind: 'tour' }) {
  if (run) endTour();
  if (homeAt) closeHome();
  if (chatOpen()) myraOpen(false);
  $('mBubble').classList.remove('on');
  $('coach').classList.add('on');
  run = {
    table,
    way,
    board: session.board.id,
    shown: [],
    at: -1,
    from: null,
    nice: false,
    poll: pollTour(),
    ringAt: null,
    back:
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null,
    hold: null,
  };
  addEventListener('resize', placeCoach);
  step(1);
}

/** Ends the tour. Given how, it was a way out of onboarding: left early from a step, or finished. */
function endTour(how?: 'ended' | 'finished') {
  if (!run) return;
  clearInterval(run.poll);
  removeEventListener('resize', placeCoach);
  run.hold?.refold();
  const back = run.back,
    core = isCore(run);
  run = null;
  $('coach').classList.remove('on');
  // no step is on once it ends, so the next tour is seen to begin only when its first step is
  delete document.body.dataset.tour;
  delete $('coachCard').dataset.step;
  // back to where it was, unless that has gone from sight (such as setup's Show me around), so it isn't left on the card
  if (back?.isConnected && back.checkVisibility()) back.focus({ preventScroll: true });
  else if (document.activeElement instanceof HTMLElement && $('coach').contains(document.activeElement))
    document.activeElement.blur();
  if (how && core) onboardingOver({ tour: how });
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
  const first = run.at === -1;
  run.at = i;
  run.nice = false;
  if (st.column !== run.hold?.column) {
    run.hold?.refold();
    run.hold = null;
    if (st.column) void holdOpen(run, st.column);
  }
  // a try-it that opened the chat leaves it open only until the step after
  if (chatOpen()) myraOpen(false);
  $('coachCard').dataset.step = st.id;
  // what a step needs to show, such as the connect step's dot, keys off this in web/style.css
  document.body.dataset.tour = st.id;
  $('coachStep').textContent = counterOf(run.shown, i);
  $('coachText').textContent = wordsOf(st, c, visible);
  $('coachTry').textContent = st.try?.text ?? '';
  $('coachTry').classList.remove('yay');
  drawActs(run);
  const now = counts(),
    ready = !!st.try && (!st.try.ready || st.try.ready(now, c));
  run.from = ready ? now : null;
  $('coachTry').style.display = ready ? '' : 'none';
  placeCoach();
  // the keyboard is on Continue, unless a try-it left you typing, such as in the note you just made. The first step
  // takes it from a prototype board's chat, which keeps her input focused.
  if (!session.editing && (first || !isTyping(document.activeElement)))
    (firstRow() ?? $('coachNext')).focus({ preventScroll: true });
  goos[6]?.hop();
}

// The step's column opens; once it has, the ring moves onto it. When no step on the card needs it by then, it folds
// straight back.
async function holdOpen(r: Run, column: Foldable) {
  const hold: Hold = { column, refold: () => {} };
  r.hold = hold;
  const refold = await openForAWhile(column);
  if (run !== r || r.hold !== hold) return refold();
  hold.refold = refold;
  placeCoach();
}

// Each quarter second while the tour runs: the ring follows a panel that moved or was minimised, the try-it's ready
// gate opens or closes, and a done try-it moves on.
function tick() {
  if (!run || run.nice) return;
  const r = run,
    at = r.at,
    st = r.table[at];
  if (!st) return;
  const c = context(),
    now = counts();
  // done before anything else: the chat a try-it opens can cover its own target
  if (st.try && r.from && st.try.done(r.from, now)) {
    r.nice = true;
    $('coachTry').textContent = 'Nice! ✦';
    $('coachTry').classList.add('yay');
    $('coachTry').style.display = '';
    hopMyra();
    setTimeout(() => run === r && r.at === at && step(1), 1200);
    return;
  }
  // the target went (a panel hidden, a tool switched off) and no fallback is seen: on to the next step that shows
  if (aimOf(st, c, visible).kind === 'skip') return step(1);
  const shown = shownSteps(r.table, c, visible);
  if (shown.join() !== r.shown.join()) {
    r.shown = shown;
    $('coachStep').textContent = counterOf(shown, at);
    drawActs(r);
  }
  placeCoach();
  if (!st.try) return;
  const ready = !st.try.ready || st.try.ready(now, c);
  // a gate that opens starts the counts again, so what happened while it was closed doesn't count
  if (ready && !r.from) r.from = now;
  if (!ready) r.from = null;
  $('coachTry').style.display = ready ? '' : 'none';
}

const pollTour = () => setInterval(tick, 250);

// The check is for someone acting on the board, so it stops while nobody is looking and catches up when they are back.
onAway(on => {
  if (!run) return;
  clearInterval(run.poll);
  if (on) return;
  run.poll = pollTour();
  tick();
});

// Her offers at the end: with thinking, two that need it; without, to set thinking up, which is what's missing. Whatever
// else offers something (the beta's board) goes first.
function finish() {
  const core = !!run && isCore(run),
    next = run?.way.kind === 'chapter' ? run.way.next : null;
  if (next) return next();
  endTour();
  if (!core) return;
  const first = tourEndOffers(),
    name = settings.name ? `, ${settings.name}` : '';
  if (canThink())
    say(`You're ready${name}! Click me whenever you want help ✦`, 0, [
      ...first,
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
  else
    say(`You're ready${name}! I can plan and build too once my thinking is on. Want to set it up now?`, 0, [
      ...first,
      { label: 'Set it up', cls: 'next', run: setUpThinking },
      { label: 'Not now', run: () => say('Click me whenever you want help ✦') },
    ]);
  onboardingOver({ tour: 'finished' });
}

// thinking off: the switch for it in Settings → Myra; on, Claude Code is what's missing, so Settings → Connections,
// where its state, check again and the guide are
const setUpThinking = () =>
  settings.ai
    ? openSettingsAt('connections')
    : openSettingsAt('myra', document.querySelector('#settings [data-set="ai"]')?.closest('.set-row'));

// Rings the step's target (or its fallback) and puts the card beside it. Only writes when something moved.
function placeCoach() {
  if (!run) return;
  const st = run.table[run.at];
  if (!st) return;
  const aim = aimOf(st, context(), visible),
    t = aim.kind === 'ring' ? visibleEl(aim.sel) : null,
    card = $('coachCard'),
    ring = $('coachRing');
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
  if (run.way.kind === 'list' && e.key !== 'Escape') return listKeys(e);
  if (e.key === 'Enter') {
    e.preventDefault();
    $('coachNext').click();
    return true;
  }
  if (e.key === 'Escape') {
    endTour('ended');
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
  $('coachSkip').onclick = () => (run?.way.kind === 'chapter' ? run.way.list() : endTour('ended'));
  $('coachX').onclick = () => endTour('ended');
  // a prototype's tour is about the board it started on; the core tour is about any
  whenOpened(() => {
    if (run && !isCore(run) && run.board !== session.board.id) endTour();
  });
  $('coachCard').addEventListener('pointerdown', e => e.stopPropagation());
}
