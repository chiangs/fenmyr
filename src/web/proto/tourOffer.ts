import { startTour } from '../app/tour.ts';
import { $ } from '../core/dom.ts';
import { rememberedIds } from '../core/remembered.ts';
import { session } from '../core/state.ts';
import { PROTO_TOUR } from './tourSteps.ts';

// The first prototype board opened offers its tour, once, under what Myra has said in the docked chat: her greeting, or
// her last line. Drawn, it has been offered, as the rules and design offer is, so it isn't made again after a restart.
// It stays on that board, unanswered, until the page closes or the person writes to her. It comes before the rules and
// design offer, which waits for a build, so by then the person has written and this one has gone.
const OFFERED = rememberedIds('fenmyr:toursOffered', 8),
  TOUR_ID = 'prototype';
// the board it was offered on while it waits for an answer
let waiting = '';

const answered = () => {
  waiting = '';
  $('mcList').querySelector('.mc-offer')?.remove();
};

/** The offer, for the open board's chat as it is drawn, or null when it isn't one to make. */
export function tourOffer(): HTMLElement | null {
  const b = session.board;
  if (b?.kind !== 'prototype') return null;
  if (waiting !== b.id) {
    if (OFFERED.has(TOUR_ID)) return null;
    OFFERED.add(TOUR_ID);
    waiting = b.id;
  }
  const box = document.createElement('div'),
    acts = document.createElement('div'),
    show = document.createElement('button'),
    later = document.createElement('button');
  box.className = 'mc-msg myra mc-offer';
  box.textContent = 'Want a quick look around? It takes half a minute ✦';
  acts.className = 'm-acts';
  show.className = 'next';
  show.textContent = 'Show me';
  show.onclick = () => {
    answered();
    startTour(PROTO_TOUR);
  };
  later.className = 'm-quiet';
  later.textContent = 'Not now';
  later.onclick = () => {
    answered();
    $('mcInput').focus();
  };
  acts.append(show, later);
  box.append(acts);
  return box;
}

/** The person wrote to her: the offer goes, unanswered. */
export const tourOfferGone = () => {
  if (waiting) answered();
};
