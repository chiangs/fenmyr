// The Org chart and Flow chart starter boards. Each is a worked example whose notes each teach one move on a wire's bar:
// the Org chart is all Hierarchy wires, the Flow chart all Flow wires. The controls the notes name are the ones in
// src/web/selbar/wireBar.ts, and tests/wireStarters.ts holds the notes to them.
import type { Card, CardOf, Wire } from '../../shared/model.ts';
import { applyKind, type Kind } from '../../shared/wireKind.ts';
import { setLabel } from '../../shared/wireLabel.ts';
import type { card as makeCard } from './boards.ts';

type Make = typeof makeCard;
type Mint = () => string;
type Note = Partial<CardOf<'note'>>;

// a note's example words, then the move to try on the wires beside it
const words = (example: string, tryThis: string) => `${example}\n\n${tryThis}`;

// the notes by key, and the wires between them by key, so a board reads as its layout and then its links
function kit(card: Make, mint: Mint) {
  const C: Record<string, Card> = {};
  const note = (key: string, o: Note) => (C[key] = card('note', { w: 240, ...o }));
  const idOf = (key: string) => C[key]?.id ?? '';
  const wire = (from: string, to: string, kind: Kind, tweak: (l: Wire) => void = () => {}): Wire => {
    const l: Wire = { id: mint(), a: idOf(from), b: idOf(to) };
    applyKind(l, kind);
    tweak(l);
    return l;
  };
  return { note, wire };
}

const myra = (card: Make, x: number, y: number, h: number, body: string) =>
  card('note', { x, y, w: 280, h, r: 1.5, title: 'Myra’s how-to', body, color: 'white', myra: true });

// The notes are 240 wide and their heights are the words' own with room to spare, since a note keeps the height it is
// given and cuts off what does not fit.
const LEAD_H = 232;

/** The Bog Notes team as roles: a founder, three leads and the team under them, every wire Hierarchy. Backend engineer
 *  has no wire on purpose, for Engineering's note to send people to draw one. */
export function orgChart(card: Make, mint: Mint) {
  const { note, wire } = kit(card, mint);
  const rows = { founder: 60, leads: 410, team: 760 };
  const cards = [
    card('bigTitle', { x: 18, y: -40, text: 'Bog Notes team' }),
    note('founder', {
      x: 580,
      y: rows.founder,
      h: LEAD_H,
      title: 'Founder',
      body: words(
        'Sets where Bog Notes is going.',
        'Every wire here is Hierarchy, so their corners are square. To make your own, select a wire, then Kind, then Hierarchy.',
      ),
      color: 'sky',
    }),
    note('design', {
      x: 110,
      y: rows.leads,
      h: LEAD_H,
      title: 'Design',
      body: words(
        'Looks after how Bog Notes feels in your hands.',
        'Select a wire below me and drag the dot where it turns. The other wire from this card turns with it.',
      ),
      color: 'butter',
    }),
    note('eng', {
      x: 580,
      y: rows.leads,
      h: LEAD_H,
      title: 'Engineering',
      body: words(
        'Builds and looks after the app.',
        'Hover over me and drag from the dot on my right edge onto Backend engineer. The new wire starts as the last Kind you chose, so pick Hierarchy first.',
      ),
      color: 'butter',
    }),
    note('community', {
      x: 1050,
      y: rows.leads,
      h: LEAD_H,
      title: 'Community',
      body: words(
        'Keeps in touch with the people who pick berries.',
        'Curved, Straight and Angled sit next to Kind. Try Curved on the wire below, then Angled to bring the corners back.',
      ),
      color: 'butter',
    }),
    note('designer', {
      x: 18,
      y: rows.team,
      w: 200,
      h: 130,
      title: 'Product designer',
      body: 'Draws the screens for the first trip.',
      color: 'mint',
    }),
    note('hiring', {
      x: 242,
      y: rows.team,
      w: 200,
      h: 252,
      title: 'Hiring: a second designer',
      body: words(
        'Helps draw the trip screens.',
        'Its wire is Dashed: a dashed wire is a role not filled yet. Select a wire and press Dashed.',
      ),
      color: 'peach',
    }),
    note('mobile', {
      x: 488,
      y: rows.team,
      w: 200,
      h: 130,
      title: 'Mobile engineer',
      body: 'Builds Bog Notes for phones.',
      color: 'mint',
    }),
    note('backend', {
      x: 712,
      y: rows.team,
      w: 200,
      h: 130,
      title: 'Backend engineer',
      body: 'Keeps saved spots safe. No wire yet.',
      color: 'mint',
    }),
    note('host', {
      x: 1070,
      y: rows.team,
      w: 200,
      h: 150,
      title: 'Community host',
      body: 'Welcomes new pickers and answers their questions.',
      color: 'mint',
    }),
    myra(
      card,
      1000,
      rows.founder,
      246,
      'Read the chart from the top: each wire runs down to who belongs to the card above.\n\nTry the moves on the cards, then ask me to add the team and I’ll draw it as a hierarchy.',
    ),
  ];
  const wires = [
    wire('founder', 'design', 'hierarchy'),
    wire('founder', 'eng', 'hierarchy'),
    wire('founder', 'community', 'hierarchy'),
    wire('design', 'designer', 'hierarchy'),
    wire('design', 'hiring', 'hierarchy', l => {
      l.dash = true;
    }),
    wire('eng', 'mobile', 'hierarchy'),
    wire('community', 'host', 'hierarchy'),
  ];
  return { cards, wires, tray: [] };
}

/** Saving a berry spot as steps, one decision and a loop back, every wire Flow. Signal? is a note in a colour of its own
 *  until a card can be a diamond (#104). */
export function flowChart(card: Make, mint: Mint) {
  const { note, wire } = kit(card, mint);
  const col = { a: 0, b: 340, c: 680, d: 1020 },
    // each row is a line the middles of its notes sit on, so the wires along it run level whatever the notes' heights
    row = { top: 175, middle: 495, bottom: 810 },
    at = (x: number, mid: number, h: number) => ({ x, y: mid - h / 2, h });
  const cards = [
    card('bigTitle', { x: 0, y: -40, text: 'Saving a berry spot' }),
    note('start', {
      ...at(col.a, row.top, 232),
      title: 'Start',
      body: words(
        'You find a good patch of berries.',
        'Every wire here is Flow, so each ends in an arrowhead. To make your own, select a wire, then Kind, then Flow.',
      ),
      color: 'mint',
    }),
    note('open', {
      ...at(col.b, row.top, 140),
      title: 'Open Bog Notes',
      body: 'Pull your phone out of your pocket.',
      color: 'sky',
    }),
    note('tap', {
      ...at(col.c, row.top, 140),
      title: 'Tap Save spot',
      body: 'One tap saves where you are standing.',
      color: 'sky',
    }),
    note('photo', {
      ...at(col.d, row.top, 210),
      title: 'Add a photo',
      body: words(
        'A quick picture of the patch, if you have a hand free.',
        'Its wire is Dashed, which means optional. Select a wire and press Dashed.',
      ),
      color: 'lilac',
    }),
    note('wait', {
      ...at(col.b, row.middle, 212),
      title: 'Wait a moment',
      body: words(
        'The spot stays on your phone until the signal comes back.',
        'Select the Try again wire and press Flip: the arrowhead moves to the other end.',
      ),
      color: 'sky',
    }),
    note('signal', {
      ...at(col.c, row.middle, 232),
      title: 'Signal?',
      body: words(
        'Can your phone reach the internet right here?',
        'Yes and No are words on the wires. Select a wire and press Label, or double-click it, to type your own.',
      ),
      color: 'butter',
    }),
    note('end', {
      ...at(col.c, row.bottom, 140),
      title: 'End',
      body: 'The spot is saved, ready for the next trip.',
      color: 'mint',
    }),
    myra(
      card,
      col.d,
      row.middle - 135,
      270,
      'Follow the arrowheads from Start to End. Signal? has two ways out, and Try again loops back so nobody gets stuck.\n\nAsk me to add steps, or to turn your own notes into a flow, and I’ll draw the wires as Flow.',
    ),
  ];
  // the way on is straight, and the loop back is the one curve
  const on = (l: Wire) => {
    l.bend = 0;
  };
  const wires = [
    wire('start', 'open', 'flow', on),
    wire('open', 'tap', 'flow', on),
    wire('tap', 'photo', 'flow', l => {
      on(l);
      l.dash = true;
    }),
    wire('tap', 'signal', 'flow', on),
    wire('signal', 'end', 'flow', l => {
      on(l);
      setLabel(l, 'Yes');
    }),
    wire('signal', 'wait', 'flow', l => {
      on(l);
      setLabel(l, 'No');
    }),
    wire('wait', 'tap', 'flow', l => setLabel(l, 'Try again')),
  ];
  return { cards, wires, tray: [] };
}
