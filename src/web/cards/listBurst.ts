import type { Card } from '../../shared/model.ts';
import { world } from '../core/dom.ts';
import { cardEl } from '../ui/dom.ts';
import { motionOff } from '../ui/motion.ts';

const SQUARES = 12;
// how far in from the card's top-left corner the burst starts, inside the card's rounded corner
const INSET = 16;

/** Sends a burst of confetti up and out from the top-left corner of a checklist card that was just finished, like a
 *  firework: each square leaves fast, leans away from the card, curves over and drops as it fades. The flight is CSS (`.list-burst` in style.css), where random()
 *  gives each square its own speed, drift and spin. A square keeps its random values for life, so each burst makes new
 *  ones and takes them away when they have landed. */
export function burstFrom(c: Card) {
  if (motionOff()) return;
  const w = cardEl(c.id)?.offsetWidth ?? c.w;
  const burst = document.createElement('div');
  burst.className = 'list-burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${c.x + INSET}px`;
  burst.style.top = `${c.y + INSET}px`;
  burst.style.setProperty('--burst-w', `${w}px`);
  for (let i = 0; i < SQUARES; i++) burst.append(document.createElement('i'));
  // each square runs two animations of the same length; the one that fades it says when it has landed. A square's
  // animation is cancelled rather than ended when something hides it, and either way it is done.
  let landed = 0;
  const land = (e: AnimationEvent) => {
    if (e.animationName === 'list-burst' && ++landed === SQUARES) burst.remove();
  };
  burst.addEventListener('animationend', land);
  burst.addEventListener('animationcancel', land);
  world.append(burst);
}
