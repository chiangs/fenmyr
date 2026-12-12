// How tall a to-do list card has to be to show all its words, worked out without a screen from the card's width: a line
// of the list holds about one character for each 8.3 px of room left beside the tick, and a line of the title one for each
// 12.7 px. It is a little generous, since a word that doesn't fit moves to the next line. The sizes are those of the card's
// own style (its padding, the title's 22 px and an item's 14 px on a 19 px line), and tests/checklistFit.ts compares it
// with a card drawn in the app.
const PAD = 16;
const TICK_AND_PAD = 57;
const TITLE_PAD = 36;
const ITEM_CHARS = 8.3;
const TITLE_CHARS = 12.7;
const TITLE_LINE = 22;
const ITEM_LINE = 19;
const ITEM_GAP = 6;
// the title's gap below, then the add-an-item line: its gap above and its own height
const BELOW_TITLE = 8;
const ADD_ITEM = 8 + 16;

const lines = (words: string, perLine: number) => Math.max(1, Math.ceil([...words].length / perLine));

export function checklistHeight(title: string | undefined, items: readonly string[], w: number) {
  const item = Math.max(8, Math.floor((w - TICK_AND_PAD) / ITEM_CHARS)),
    head = title ? lines(title, Math.max(6, Math.floor((w - TITLE_PAD) / TITLE_CHARS))) * TITLE_LINE + BELOW_TITLE : 0,
    list = items.reduce((sum, t) => sum + lines(t, item) * ITEM_LINE, 0) + Math.max(0, items.length - 1) * ITEM_GAP;
  return 2 * PAD + head + list + ADD_ITEM + 2;
}
