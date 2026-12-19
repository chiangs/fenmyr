// The Swim lanes starter board: a small expense claim in three lanes, each a section named for who does the work, with the
// steps in the lane of whoever does them and in columns by their order, so the wires mostly run left to right. It is
// filled in as a process build reads a board (the lane says who, a note's Title is what happens and its Body the details
// and how long), and its side notes are tagged #ignore so a build is sent the steps and none of the tips.
import { IGNORE_TAG } from '../../shared/ignoreTag.ts';
import { setLabel } from '../../shared/wireLabel.ts';
import { kit, type Make, type Mint, type Note } from './wireStarters.ts';

// Each lane is as wide as its 7 columns, and one is stacked under the next. A section keeps its name in its
// top 58 px, so the steps hang below that and every lane's steps are centred on one line.
const STEP_W = 190,
  PITCH = 235,
  INSET = 36,
  COLUMNS = 7,
  LANE_W = INSET * 2 + (COLUMNS - 1) * PITCH + STEP_W,
  LANE_H = 250,
  GAP = 30,
  NAME_H = 58;

const laneTop = (lane: number) => lane * (LANE_H + GAP);
const laneMid = (lane: number) => laneTop(lane) + NAME_H + (LANE_H - NAME_H - 24) / 2;

const LANES = [
  { name: 'Employee', color: 'sky' },
  { name: 'Manager', color: 'butter' },
  { name: 'Finance', color: 'mint' },
] as const;

const colX = (col: number) => INSET + col * PITCH;

// enough for the wire that skips the payment note to clear it, which stands taller than the two steps it joins
const SKIP_BEND = 80;

// the side notes sit under the lanes, in no lane
const TIPS_Y = laneTop(LANES.length) - GAP + 60;
const TIP_W = 260,
  TIP_PITCH = 285,
  TIP_H = 220;

/** An employee's expense claim as a process: Employee, Manager and Finance as lanes, with a handoff between them, a split
 *  on the size of the claim and a step that can be skipped. Every wire is Flow, and the words are on the two wires of the
 *  split alone. The notes beside it each teach one idea, and the controls they name are on the wire bar or the selection
 *  bar, which tests/laneStarter.ts holds them to. */
export function swimLanes(card: Make, mint: Mint) {
  const { note, wire } = kit(card, mint);
  // a step: in its lane, in its column, centred on the lane's line, whatever its height
  const step = (lane: number, col: number, h: number, title: string, body: string, o: Note = {}) =>
    note(title, { x: colX(col), y: laneMid(lane) - h / 2, w: STEP_W, h, r: 0, title, body, color: 'white', ...o });
  // a side note: how to read the board, and no part of the process, so a build leaves it out
  const tip = (at: number, r: number, title: string, body: string) =>
    note(title, {
      x: at * TIP_PITCH,
      y: TIPS_Y,
      w: TIP_W,
      h: TIP_H,
      r,
      title,
      body,
      color: 'white',
      tags: [IGNORE_TAG],
    });

  const cards = [
    card('bigTitle', { x: 0, y: -90, text: 'Expense claim' }),
    ...LANES.map(({ name, color }, i) =>
      card('section', { x: 0, y: laneTop(i), w: LANE_W, h: LANE_H, r: 0, name, color }),
    ),
    step(0, 0, 140, 'Start', 'An employee pays for something for work and keeps the receipt.', { color: 'mint' }),
    step(0, 1, 165, 'Submit the claim', 'Fills in the amount and adds a photo of each receipt, takes 15 minutes.'),
    step(1, 2, 120, 'Approve the claim', 'Checks the spend was agreed, takes 1 day.'),
    step(2, 3, 140, 'Check the receipts', 'Matches each receipt to the amount claimed, takes 2 days.'),
    step(2, 4, 140, 'Pay the claim', 'Pays the amount into the employee’s bank account, takes 3 days.'),
    step(2, 5, 165, 'Send a payment note', 'Emails the employee what was paid and when, takes 10 minutes.', {
      color: 'lilac',
    }),
    step(2, 6, 140, 'End', 'The employee is paid and the claim is closed.', { color: 'mint' }),
    tip(
      0,
      -0.5,
      'A lane is who does the work',
      'Each lane is a section named for a person or a team. A step sits in the lane of whoever does it. Drag a step to another lane to give it to them.',
    ),
    tip(
      1,
      0.5,
      'A handoff crosses lanes',
      'When a wire leaves one lane for another, the work changes hands. Submit the claim passes the claim from Employee to Manager.',
    ),
    tip(
      2,
      -0.5,
      'Words where the way splits',
      'Approve the claim has two ways on, so each wire says which. A step that can be skipped is shown by a dashed wire instead. Select a wire and press Label, or double-click it, to type your own.',
    ),
    tip(
      3,
      0.5,
      'Dashed means optional',
      'A dashed wire leads to a step that can be skipped, like the payment note. Select a wire and press Dashed.',
    ),
    tip(
      4,
      -0.5,
      'Make it run',
      'Select the three lanes and press Prototype this. It makes a process you can run, case by case, from the steps and wires here.',
    ),
  ];
  // the way on is straight, so a handoff is a line from one lane to the next, and skipping the payment note is the one
  // curve, over the note from the top of Pay the claim to the top of End, so its arrowhead is clear of the note's own
  const on = (l: { bend?: number }) => {
    l.bend = 0;
  };
  const wires = [
    wire('Start', 'Submit the claim', 'flow', on),
    wire('Submit the claim', 'Approve the claim', 'flow', on),
    wire('Approve the claim', 'Check the receipts', 'flow', l => {
      on(l);
      setLabel(l, 'over £1,000');
    }),
    wire('Approve the claim', 'Pay the claim', 'flow', l => {
      on(l);
      setLabel(l, 'up to £1,000');
    }),
    wire('Check the receipts', 'Pay the claim', 'flow', on),
    wire('Pay the claim', 'Send a payment note', 'flow', l => {
      on(l);
      l.dash = true;
    }),
    wire('Pay the claim', 'End', 'flow', l => {
      l.pa = { u: 0.5, v: 0 };
      l.pb = { u: 0.5, v: 0 };
      l.bend = -SKIP_BEND;
    }),
    wire('Send a payment note', 'End', 'flow', on),
  ];
  return { cards, wires, tray: [] };
}
