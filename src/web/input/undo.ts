import { renderAll } from '../canvas/render.ts';
import { restoreStep } from '../core/history.ts';
import { endEdit } from '../edit/editing.ts';
import { say } from '../myra/say.ts';
import { renderPalette } from '../ui/palette.ts';

const redraw = () => {
  endEdit();
  renderAll();
  renderPalette();
};

/** Undo (-1) or redo (1): the board as it was a step before or after, drawn again. */
export function travel(dir: -1 | 1) {
  if (!restoreStep(dir, redraw)) say(dir < 0 ? 'Nothing left to undo' : 'Nothing to redo', 1800);
}
