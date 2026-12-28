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

// The preview's page, `width` wide, shrunk to the room its pane has and as tall as that room. It is zoomed rather than
// scaled where it can be: a page scaled by a transform is drawn at full size and shrunk, so its text blurred while it
// scrolled. But a zoomed page keeps its scrollbar and its 1 px borders at their size on screen, so they take more of the
// page the further it is zoomed out, and at a third of its size a page lost about 30 px of its width to its scrollbar.
// So it is zoomed down to ZOOM_FLOOR, where that costs at most 5 px, and scaled the rest of the way, where it is too
// small to read anyway. Its height is a whole number of pixels once zoomed, and the scale down is worked out from it,
// so the page ends on whole pixels of the window: an edge between two pixels lets each layer under it show through,
// and the row below the page changed colour from one opening to the next.
export const ZOOM_FLOOR = 0.75;
export function fitPage(width: number, roomWide: number, roomHigh: number) {
  const across = Math.min(1, roomWide / width),
    zoom = Math.max(across, ZOOM_FLOOR),
    rest = across / zoom,
    zoomedHigh = Math.round(roomHigh / rest);
  return { across, zoom, rest, down: roomHigh / zoomedHigh || rest, tall: zoomedHigh / zoom };
}
