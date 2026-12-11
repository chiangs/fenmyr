import type { Card } from '../../shared/model.ts';
import { world } from '../core/dom.ts';
import { cardEl } from '../ui/dom.ts';
import { motionOff } from '../ui/motion.ts';

const SQUARES = 12;

/** Sends a burst of confetti out from a checklist card that was just finished. The spread, the angles and the fade are
 *  CSS (`.list-burst` in style.css), where random() gives each square its own spot. A square keeps its random values
 *  for life, so each burst makes new ones and takes them away when they have landed. */
export function burstFrom(c: Card) {
  if (motionOff()) return;
  const el = cardEl(c.id),
    w = el?.offsetWidth ?? c.w,
    h = el?.offsetHeight ?? c.h;
  const burst = document.createElement('div');
  burst.className = 'list-burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${c.x + w / 2}px`;
  burst.style.top = `${c.y + h / 2}px`;
  burst.style.setProperty('--burst-w', `${w}px`);
  burst.style.setProperty('--burst-h', `${h}px`);
  for (let i = 0; i < SQUARES; i++) {
    const sq = document.createElement('i');
    sq.style.setProperty('--burst-k', String(i));
    burst.append(sq);
  }
  // a square's animation is cancelled rather than ended when something hides it, and either way it is done
  let landed = 0;
  const land = () => {
    if (++landed === SQUARES) burst.remove();
  };
  burst.addEventListener('animationend', land);
  burst.addEventListener('animationcancel', land);
  world.append(burst);
}
