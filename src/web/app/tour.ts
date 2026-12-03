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
import { type Counts, TOUR } from './tourSteps.ts';

const counts = (): Counts => ({
  cards: session.board.cards.length,
  tray: session.board.tray.length,
  screens: session.board.cards.filter(c => c.type === 'screen').length,
});

let tourAt = -1;
let tourPoll: ReturnType<typeof setInterval> | undefined;

export function startTour() {
  if (homeAt) closeHome();
  if (chatOpen()) myraOpen(false);
  $('mBubble').classList.remove('on');
  $('coach').classList.add('on');
  tourGo(0);
}

function endTour() {
  clearInterval(tourPoll);
  tourAt = -1;
  $('coach').classList.remove('on');
}

function tourGo(i: number) {
  clearInterval(tourPoll);
  if (i >= TOUR.length) {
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
    return;
  }
  const st = TOUR[i];
  if (!st) return;
  tourAt = i;
  const start = counts();
  $('coachStep').textContent = `${i + 1} of ${TOUR.length}`;
  $('coachText').textContent = st.text;
  $('coachTry').textContent = st.try || '';
  $('coachTry').classList.remove('yay');
  $('coachTry').style.display = st.try ? '' : 'none';
  $('coachNext').textContent = i === TOUR.length - 1 ? 'Done ✦' : 'Continue';
  placeCoach();
  goos[6]?.hop();
  const done = st.done;
  if (done)
    tourPoll = setInterval(() => {
      if (tourAt !== i || !done(start, counts())) return;
      clearInterval(tourPoll);
      $('coachTry').textContent = 'Nice! ✦';
      $('coachTry').classList.add('yay');
      hopMyra();
      setTimeout(() => tourAt === i && tourGo(i + 1), 1200);
    }, 250);
}

function placeCoach() {
  const st = TOUR[tourAt];
  if (!st) return;
  const t = st.el && document.querySelector(st.el),
    card = $('coachCard'),
    ring = $('coachRing');
  const r = t instanceof Element ? t.getBoundingClientRect() : null,
    ok = r && r.width > 0 && r.height > 0,
    cw = card.offsetWidth,
    ch = card.offsetHeight,
    W = innerWidth,
    H = innerHeight;
  ring.style.display = ok ? '' : 'none';
  $('coach').classList.toggle('dim', !ok);
  let x = (W - cw) / 2,
    y = (H - ch) / 2;
  if (r && ok) {
    Object.assign(ring.style, {
      left: `${r.left - 8}px`,
      top: `${r.top - 8}px`,
      width: `${r.width + 16}px`,
      height: `${r.height + 16}px`,
    });
    if (st.side === 'top') {
      x = r.left + r.width / 2 - cw / 2;
      y = r.top - ch - 26;
    } else if (st.side === 'left') {
      x = r.left - cw - 26;
      y = r.top + Math.min(r.height, 300) / 2 - ch / 2;
    } else if (st.side === 'right') {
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
    !$('coach').classList.contains('on') ||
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
  $('coachNext').onclick = () => tourGo(tourAt + 1);
  $('coachSkip').onclick = endTour;
  $('coachCard').addEventListener('pointerdown', e => e.stopPropagation());
}
