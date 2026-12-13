import { flowCardIds } from '../../src/shared/flowCards.ts';
import type { Card } from '../../src/shared/model.ts';
import { pilotsRaw } from './simPilots.ts';

// The cards of the AI pilot ideas board, as the tests of Simulate's panel put them on a process prototype's board: every card its
// flow.json names, a note titled for its id ("triage load") but for the intake, "Ideas come in", and Triage team, a section.
const box = { x: 0, y: 0, w: 220, h: 140 };

export const note = (id: string, title?: string): Card => ({
  ...box,
  id,
  type: 'note',
  ...(title === undefined ? {} : { title }),
});
export const section = (id: string, name: string): Card => ({ ...box, w: 600, h: 300, id, type: 'section', name });

export const pilotCards = (flow: unknown = pilotsRaw()): Card[] =>
  flowCardIds(flow).map(id => {
    if (id === 'intake') return note(id, 'Ideas come in');
    if (id === 'triage-team') return section(id, 'Triage team');
    return note(id, id.replace(/-/g, ' '));
  });
