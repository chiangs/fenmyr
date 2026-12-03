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
import { closestTo, elementById } from '../ui/dom.ts';
import { setSeg } from '../ui/seg.ts';
import { onboardingOver } from './afterOnboarding.ts';
import { startTour } from './tour.ts';

const nameField = () => elementById('obName', HTMLInputElement);
const each = (selector: string, f: (el: HTMLElement) => void) => {
  for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) f(el);
};

// ---------- first run: set up with Myra, then an optional hands-on tour (tour.ts) ----------
const OB_N = 5;
let obAt = 0;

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
  if (obAt === 2) showConnections(true);
  if (obAt === OB_N - 1) $('obDoneTitle').textContent = `You're all set${settings.name ? `, ${settings.name}` : ''}!`;
  if (obAt === 0) setTimeout(() => nameField().focus(), 50);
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
  } catch (_e) {}
  $('onboard').classList.remove('on');
  if (tour) setTimeout(startTour, 350);
  else {
    say(`Have fun${settings.name ? `, ${settings.name}` : ''}! Click me anytime to chat ✦`, 6000);
    onboardingOver({ tour: 'skipped' });
  }
}

export function obKeys(e: KeyboardEvent) {
  if (closestTo(e.target, 'input')) return;
  if (e.key === 'ArrowRight') obGo(obAt + 1);
  if (e.key === 'ArrowLeft') obGo(obAt - 1);
  if (e.key === 'Enter' && !closestTo(e.target, 'button')) {
    e.preventDefault();
    obAt < OB_N - 1 ? $('obNext').click() : $('obTour').click();
  }
}

export function init60() {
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
    e.stopPropagation();
  };

  $('redoSetup').onclick = openSetup;

  $('addExample').onclick = async () => {
    closeSettings();
    await createExample();
  };

  $('redoTour').onclick = () => {
    closeSettings();
    setTimeout(startTour, 250);
  };

  if (Fenmyr.web) document.body.classList.add('web');

  each('.get-app', b => {
    b.onclick = e => {
      e.stopPropagation();
      getApp();
    };
  });
}
