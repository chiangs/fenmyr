import { renderCard } from '../canvas/render.ts';
import { renderWires } from '../canvas/wires.ts';
import { parentOf } from '../cards/collection.ts';
import { tilt } from '../core/base.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';

// without AI (switched off, or Claude Code not installed) Myra still helps with the simple stuff, right here on your computer
export function tidyNotes() {
  const notes = session.board.cards.filter(c => c.type === 'note' && !parentOf(c.id));
  if (!notes.length) return 0;
  const x0 = Math.min(...notes.map(c => c.x)),
    y0 = Math.min(...notes.map(c => c.y));
  notes.forEach((c, i) => {
    c.x = x0 + (i % 4) * 250;
    c.y = y0 + Math.floor(i / 4) * 180;
    c.r = tilt();
    renderCard(c);
  });
  renderWires();
  save();
  return notes.length;
}
