import { renderAll } from '../canvas/render.ts';
import { renderTray } from '../canvas/tray.ts';
import { renderWires } from '../canvas/wires.ts';
import { clamp } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { createExample } from '../library/create.ts';
import { emptyBoard } from '../model/boards.ts';
import { getApp } from '../myra/chat.ts';
import { goos } from '../myra/goos.ts';
import { showConnections } from '../myra/helpers.ts';
import { say } from '../myra/say.ts';
import { closeSettings } from '../settings/colors.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { closestTo, elementById, htmlIn } from '../ui/dom.ts';
import { setSeg } from '../ui/seg.ts';
import { onboardingOver } from './afterOnboarding.ts';
import { startTour, startTourHere } from './tour.ts';
import { TOUR } from './tourSteps.ts';

const nameField = () => elementById('obName', HTMLInputElement);
const each = (selector: string, f: (el: HTMLElement) => void) => {
  for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) f(el);
};

// ---------- first run: set up with Myra, then an optional hands-on tour (tour.ts) ----------
const OB_N = 5;
let obAt = 0;

const shown = (el: Element | null) => el instanceof HTMLElement && el.checkVisibility({ visibilityProperty: true });

const hides = (el: Element | null) =>
  !shown(el) || (el === $('obNext') && obAt === OB_N - 1) || (el === $('obBack') && obAt === 0);

function obGo(i: number) {
  obAt = clamp(i, 0, OB_N - 1);
  let title = '';
  each('.ob-step', s => {
    const on = Number(s.dataset.step) === obAt;
    s.classList.toggle('on', on);
    if (on) title = s.querySelector('h2')?.id ?? '';
  });
  $('onboard').setAttribute('aria-labelledby', title);
  $('obDots').innerHTML = Array.from({ length: OB_N }, (_, k) => {
    const state = k === obAt ? 'on' : k < obAt ? 'done' : '';
    return `<i class="${state}"></i>`;
  }).join('');
  $('obDots').setAttribute('aria-label', `Step ${obAt + 1} of ${OB_N}`);
  $('obBack').style.visibility = obAt ? 'visible' : 'hidden';
  $('obNext').textContent = obAt === 0 ? "Let's go" : 'Next';
  $('onboard').classList.toggle('last', obAt === OB_N - 1);
  $('obSkip').style.display = obAt === OB_N - 1 ? 'none' : '';
  if (obAt === 2) void showConnections(true);
  if (obAt === OB_N - 1) $('obDoneTitle').textContent = `You're all set${settings.name ? `, ${settings.name}` : ''}!`;
  if (obAt === 0) setTimeout(() => nameField().focus(), 50);
  // focus left on what this step hides (Next on the last step, Back on the first, a field on the step before) moves to
  // the step's own way on; Next and Back are named, since the page may not have hidden them yet
  else if (hides(document.activeElement)) (obAt === OB_N - 1 ? $('obTour') : $('obNext')).focus();
  goos[4]?.hop();
  goos[5]?.hop();
}
let firstChoice = 'example';

export function openSetup() {
  closeSettings();
  $('obFirstRow').hidden = !appState.firstRunSetup;
  firstChoice = 'example';
  paintFirst();
  nameField().value = settings.name || '';
  applySettings();
  $('onboard').classList.add('on');
  obGo(0);
}

const paintFirst = () => setSeg($('obFirst'), firstChoice);

function finishSetup(tour: boolean) {
  // first run only: the example board can be swapped for an empty one
  if (appState.firstRunSetup && firstChoice === 'empty' && session.board.name === 'My first board') {
    emptyBoard(session.board);
    renderAll();
    renderTray();
    renderWires();
    save();
  }
  appState.firstRunSetup = false;
  settings.name = nameField().value.trim().slice(0, 40);
  applySettings();
  try {
    localStorage.setItem('fenmyr:onboarded', '1');
    // ignores on purpose: storage can be blocked or full; setup then shows again on the next start
  } catch (_e) {}
  $('onboard').classList.remove('on');
  // back to the board, where the tour's card takes the focus when it starts
  if (document.activeElement instanceof HTMLElement && $('onboard').contains(document.activeElement))
    document.activeElement.blur();
  if (tour) setTimeout(() => startTour(TOUR), 350);
  else {
    say(`Have fun${settings.name ? `, ${settings.name}` : ''}! Click me anytime to chat ✦`, 6000);
    onboardingOver({ tour: 'skipped' });
  }
}

// Tab goes round the panel's own controls, since the app behind it is covered
function keepFocusIn(e: KeyboardEvent) {
  const all = htmlIn($('onboard'), 'button, input, select').filter(
    el => shown(el) && el.tabIndex >= 0 && !el.matches(':disabled'),
  );
  const first = all[0],
    last = all[all.length - 1],
    at = document.activeElement;
  const out = !(at instanceof HTMLElement) || !all.includes(at);
  if (e.shiftKey ? at === first || out : at === last || out) {
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  }
}

export function obKeys(e: KeyboardEvent) {
  // Esc is Skip setup, from anywhere in it, and keeps what was typed
  if (e.key === 'Escape') {
    e.preventDefault();
    finishSetup(false);
    return;
  }
  if (e.key === 'Tab') return keepFocusIn(e);
  if (closestTo(e.target, 'input')) return;
  if (e.key === 'ArrowRight') obGo(obAt + 1);
  if (e.key === 'ArrowLeft') obGo(obAt - 1);
  if (e.key === 'Enter' && !closestTo(e.target, 'button')) {
    e.preventDefault();
    obAt < OB_N - 1 ? $('obNext').click() : $('obTour').click();
  }
}

export function initOnboarding() {
  appState.firstRunSetup = false;

  $('obFirst').onclick = e => {
    const b = closestTo(e.target, '[data-v]');
    if (b) {
      firstChoice = b.dataset.v ?? 'example';
      paintFirst();
    }
  };

  $('obNext').onclick = () => {
    if (obAt === 0) {
      settings.name = nameField().value.trim().slice(0, 40);
      applySettings();
    }
    obGo(obAt + 1);
  };

  $('obBack').onclick = () => obGo(obAt - 1);

  $('obSkip').onclick = () => finishSetup(false);

  $('obTour').onclick = () => finishSetup(true);

  $('obExplore').onclick = () => finishSetup(false);

  $('obRecheck').onclick = () => showConnections(true);

  $('obName').onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('obNext').click();
    }
    if (e.key === 'Escape' || e.key === 'Tab') obKeys(e);
    e.stopPropagation();
  };

  $('redoSetup').onclick = openSetup;

  $('addExample').onclick = async () => {
    closeSettings();
    await createExample();
  };

  $('redoTour').onclick = () => {
    closeSettings();
    setTimeout(startTourHere, 250);
  };

  if (Fenmyr.web) document.body.classList.add('web');

  each('.get-app', b => {
    b.onclick = e => {
      e.stopPropagation();
      getApp();
    };
  });
}
