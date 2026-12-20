import { cardBoard } from '../tests/support/cardLook.ts';
import type { Group, Step } from './visual-myra.ts';

// Card style set to Raised and to Grey in Default, light and dark, over a note with a label, tags and a due date, a Snow note, a list,
// a section and a kanban with a card in each column, and with the note selected. The reference has no Card style, so it ignores the
// setting and draws Flat, and each state differs there.
const select =
  (ids: string[]): Step =>
  async page => {
    await page.evaluate(x => window.__fenmyr.selectOnly(x), ids);
  };

const style = (settings: Record<string, unknown>): Group => ({
  settings,
  board: () => cardBoard,
  states: [
    ['board', async () => {}],
    ['select', select(['n1', 'k1'])],
  ],
});

export const CARD_GROUPS: Record<string, Group> = {
  'cards-raised': style({ theme: 'light', cardStyle: 'raised' }),
  'cards-grey': style({ theme: 'light', cardStyle: 'grey' }),
  'cards-raised-dark': style({ theme: 'dark', cardStyle: 'raised' }),
  'cards-grey-dark': style({ theme: 'dark', cardStyle: 'grey' }),
};
