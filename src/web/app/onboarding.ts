import type { Board } from '../../shared/model.ts';
import { fit } from '../canvas/handles.ts';
import { renderAll } from '../canvas/render.ts';
import { renderTray } from '../canvas/tray.ts';
import { renderWires } from '../canvas/wires.ts';
import { clamp } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { demoAdd } from '../library/demoPort.ts';
import { closeHome } from '../library/home.ts';
import { openBoard } from '../library/openBoard.ts';
import { destroy } from '../library/rowMenu.ts';
import { boardsIn, foldersIn } from '../library/tree.ts';
import { emptyBoard } from '../model/boards.ts';
import { goos } from '../myra/goos.ts';
import { showConnections } from '../myra/helpers.ts';
import { getApp } from '../myra/links.ts';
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
let firstChoice = 'demo';

// The example board a first run opened over, as it was made: its id and what is on it. Setup ends by deleting it, once the
// demo is added, only when the board open then is that one and holds the same, so a card moved, a word typed or a name
// changed keeps it beside the demo. Null when there was no example to replace.
let asMade: { id: string; print: string } | null = null;
const printOf = (b: Board) => JSON.stringify([b.name, b.cards, b.wires, b.tray, b.trayWires ?? []]);

export function openSetup() {
  closeSettings();
  $('obFirstRow').hidden = !appState.firstRunSetup;
  firstChoice = 'demo';
  asMade =
    appState.firstRunSetup && session.board.name === 'My first board'
      ? { id: session.board.id, print: printOf(session.board) }
      : null;
  paintFirst();
  nameField().value = settings.name || '';
  applySettings();
  $('onboard').classList.add('on');
  obGo(0);
}

const paintFirst = () => setSeg($('obFirst'), firstChoice);

// Start here, the first board of the demo project `project`, opened fitted. It is found by the project, never by its name
// across the library, which another board may share. A board of the demo lands with a view fitted to this window, so the
// fit moves nothing unless the window has changed since. False when the project has no such board, or the person chose
// to stay on a board that records.
async function openStartHere(project: string) {
  const board = foldersIn(project)
    .flatMap(f => boardsIn(f.id))
    .find(b => b.name === 'Start here');
  if (!board || !(await openBoard(board.id))) return false;
  closeHome();
  fit(session.board.cards);
  return true;
}

// Ending a first run with Demo project chosen, on a library that holds only the example board this start made: the demo is
// added, Start here opens in its place, and the example board goes if nothing on it was touched. Setup is closed by then,
// so the person may already be on it. False when the demo could not be added, which Myra has said and which leaves the
// example board as it is.
async function startWithDemo(example: { id: string; print: string }) {
  if ((await Fenmyr.list()).length !== 1) return true;
  const project = await demoAdd();
  if (!project) return false;
  // read after the add, which takes a while, and before Start here replaces the board
  const untouched = session.board.id === example.id && printOf(session.board) === example.print;
  if ((await openStartHere(project)) && untouched) await destroy('board', { id: example.id, name: 'My first board' });
  return true;
}

async function finishSetup(tour: boolean) {
  const first = appState.firstRunSetup,
    example = first && firstChoice === 'demo' ? asMade : null;
  // first run only: the example board can be swapped for an empty one
  if (first && firstChoice === 'empty' && session.board.name === 'My first board') {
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
  // the demo first, so the tour starts on Start here and Myra's line is not over her words about a demo that failed
  const added = example ? await startWithDemo(example) : true;
  if (tour) setTimeout(() => startTour(TOUR), 350);
  else {
    if (added) say(`Have fun${settings.name ? `, ${settings.name}` : ''}! Click me anytime to chat ✦`, 6000);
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
    void finishSetup(false);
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
      firstChoice = b.dataset.v ?? 'demo';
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

  $('obSkip').onclick = () => void finishSetup(false);

  $('obTour').onclick = () => void finishSetup(true);

  $('obExplore').onclick = () => void finishSetup(false);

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
    const project = await demoAdd();
    if (project) await openStartHere(project);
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
