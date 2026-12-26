// On a normal board each side can fold into rails where it stands, from Settings → Layout → Widgets or with ⌥L, ⌥R and ⌥B
// (⌥B does both): the left column into a rail of buttons, and on the right the toolbar into one column with the widgets'
// buttons under it. A prototype board is always folded, and the keys do nothing there. This sets the classes `rail-l` and
// `rail-r` on <body>, which the stylesheet reads. The keys press the switches in Settings, as ⌥S and ⌥D press their rows,
// so the switches, the saved choice and the classes follow as they do for a click. By code, as Option+L types ¬.
import { $ } from '../core/dom.ts';
import { settings } from '../settings/settings.ts';
import { clickIn, closestTo, isTyping } from './dom.ts';
import { endFolds, foldSide } from './sideFold.ts';

type Side = 'l' | 'r' | 'both';

const onProto = () => document.body.classList.contains('proto');

// with ⌥B the right side sets off this long after the left
const RIGHT_WAITS_MS = 90;
let rightWait = 0;

// whether the board was a prototype the last time the rails were applied, and null before the first time
let wasProto: boolean | null = null;

/** Puts `rail-l` and `rail-r` on <body>: on for a prototype board, and on a normal board as Settings has them. A side the
 *  person folds or opens moves there (sideFold.ts). Starting up, and opening or leaving a prototype board, switch at once. */
export function applyRails() {
  const proto = onProto(),
    asked = wasProto === false && !proto;
  if (!asked) endFolds();
  wasProto = proto;
  for (const [side, folded, wait] of [
    ['l', proto || settings.railL, 0],
    ['r', proto || settings.railR, rightWait],
  ] as const) {
    const name = `rail-${side}`,
      swap = () => void document.body.classList.toggle(name, folded);
    if (asked && document.body.classList.contains(name) !== folded) foldSide(side, swap, wait);
    else swap();
  }
}

/** Folds a side into a rail, or opens it again, by pressing its switch in Settings. Both: if either side is a column
 *  they both fold, and if both are rails they both open. A prototype board's rails stay, so it does nothing there. */
function toggleRail(side: Side) {
  if (onProto()) return;
  const folds =
    side === 'both' ? !(settings.railL && settings.railR) : !(side === 'l' ? settings.railL : settings.railR);
  rightWait = side === 'both' && settings.railL !== folds && settings.railR !== folds ? RIGHT_WAITS_MS : 0;
  for (const [key, mine] of [
    ['railL', side !== 'r'],
    ['railR', side !== 'l'],
  ] as const)
    if (mine && settings[key] !== folds) clickIn($('settings'), `[data-set="${key}"]`);
  rightWait = 0;
}

function sideOf(code: string): Side | null {
  switch (code) {
    case 'KeyL':
      return 'l';
    case 'KeyR':
      return 'r';
    case 'KeyB':
      return 'both';
    default:
      return null;
  }
}

export function initRails() {
  applyRails();
  addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const side = sideOf(e.code);
    // the board's keys are quiet while typing, in quick capture and in setup, which have their own
    if (!side || isTyping(e.target) || closestTo(e.target, 'select') || onProto()) return;
    if ($('capture').classList.contains('on') || $('onboard').classList.contains('on')) return;
    e.preventDefault();
    toggleRail(side);
  });
}
