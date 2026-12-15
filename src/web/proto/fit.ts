// The prototype board's columns, left to right: the canvas, the preview, the code and Myra's chat. Widths are what the
// person dragged them to; closed is what they folded. Kept free of the page, so the rule can be tested on its own.
export type Pane = 'preview' | 'code' | 'canvas';
// the preview never folds: it's what the person is building
export type Foldable = Exclude<Pane, 'preview'>;
export type Layout = { chat: number; preview: number; code: number; closed: Foldable[] };

export const DEFAULT_LAYOUT: Layout = { chat: 320, preview: 400, code: 360, closed: [] };
// A board nobody has laid out yet. A process's code is the kit's files and its flow, there to check a build by and not to
// shape the process with, so its column starts folded.
export const defaultLayout = (isProcess: boolean): Layout => ({ ...DEFAULT_LAYOUT, closed: isProcess ? ['code'] : [] });
export const MIN = { chat: 280, preview: 320, code: 260, canvas: 300 };
export const STRIP = 30;
export const DIVIDER = 6;

const PANES: Pane[] = ['preview', 'code', 'canvas'];
export const FOLD_ORDER: Foldable[] = ['canvas', 'code'];
const width = (p: Pane, l: Layout) => (p === 'canvas' ? MIN.canvas : l[p]);

// What's folded at this window width: the person's choice, then the canvas and then the code fold until the rest fits.
// The preview and Myra never fold; a preview too narrow for its device scales down instead.
export function fit(l: Layout, windowWidth: number): Foldable[] {
  const closed = new Set<Pane>(l.closed);
  const need = () => l.chat + PANES.reduce((n, p) => n + DIVIDER + (closed.has(p) ? STRIP : width(p, l)), 0);
  for (const p of FOLD_ORDER) if (need() > windowWidth) closed.add(p);
  return FOLD_ORDER.filter(p => closed.has(p));
}

// The preview's page, `width` wide, scaled down to the room its pane has. It is a whole number of pixels tall and ends on
// a whole pixel of the window, so down is a hair off across: an edge between two pixels lets each layer under it show
// through, and the row below the page changed colour from one opening to the next.
export function fitPage(width: number, roomWide: number, roomHigh: number) {
  const across = Math.min(1, roomWide / width),
    tall = Math.round(roomHigh / across);
  return { across, down: roomHigh / tall || across, tall };
}
