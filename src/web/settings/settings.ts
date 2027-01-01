import type { GooColors } from '../goo.ts';

// ---------- settings: Myra's color and greeting, her helpers, how the board looks ----------
// Myra's colors: a cloudberry as it ripens, plus a couple of playful ones. B body, S bead shine, D seams and shade
const GOLDEN: GooColors = { B: '#f6a63c', S: '#ffe0a0', D: '#de8526' };
export const MYRA_COLORS: Record<string, GooColors> = {
  golden: GOLDEN,
  honey: { B: '#ffc74a', S: '#fff1bd', D: '#e39d1d' },
  amber: { B: '#e88a24', S: '#ffd08a', D: '#b8621a' },
  blush: { B: '#ff9d7a', S: '#ffe1d3', D: '#e0684a' },
  unripe: { B: '#e2553c', S: '#ffb5a3', D: '#b33a25' },
  moss: { B: '#8fc65a', S: '#e4f4c4', D: '#5c9a35', L: '#2f9e72', l: '#1f6e50' },
  frost: { B: '#9cc7ea', S: '#e3f1fc', D: '#5f97c9' },
  night: { B: '#4a4f7a', S: '#8d93c9', D: '#2b2e4f' },
};

import { isRecord } from '../../shared/model.ts';
import { type ModelChoice, readModelChoice } from '../../shared/models.ts';
import type { Chattiness } from '../../shared/ops.ts';
import { isUpdateChannel, type UpdateChannel } from '../../shared/updateChannel.ts';
import { type GridShape, isGridShape } from '../canvas/gridLook.ts';
import { DEFAULT_GRID, nearestGridSize } from '../canvas/gridTile.ts';

// keeps the default's type as all three values, not just 'normal'
const chattiness = (c: Chattiness) => c;
const NORMAL = chattiness('normal');
const isChat = (v: unknown): v is Chattiness => v === 'quiet' || v === 'normal' || v === 'chatty';
// and the grid's default is any shape, not just 'dot'
const shape = (s: GridShape) => s;
// how a note, a list, a section and a kanban's cards sit on the board: flat as they always have, raised off it in their own colours,
// or raised in the panel's colour with their own as a splash in a corner (#1041)
export const CARD_STYLES = ['flat', 'raised', 'splash'] as const;
export type CardStyle = (typeof CARD_STYLES)[number];
const isCardStyle = (v: unknown): v is CardStyle => CARD_STYLES.some(s => s === v);
const cardStyle = (s: CardStyle) => s;
// which corner of a Splash card its colour sits in, at the right
export const SPLASH_CORNERS = ['top', 'bottom'] as const;
export type SplashCorner = (typeof SPLASH_CORNERS)[number];
const isSplashCorner = (v: unknown): v is SplashCorner => SPLASH_CORNERS.some(c => c === v);
const splashCorner = (c: SplashCorner) => c;
// how lively Myra is. Each step has strictly less of her than the one before: hidden is calmest with her character gone as well
const MYRA_LEVELS = ['lively', 'calm', 'calmest', 'hidden'] as const;
type MyraLevel = (typeof MYRA_LEVELS)[number];
const isMyraLevel = (v: unknown): v is MyraLevel => MYRA_LEVELS.some(l => l === v);

export const DEFAULTS = {
  defaultFont: '',
  iconStyle: 'regular',
  // whether a theme that prints each note's colour name on it (Clear, Lantern) does; no other theme prints it
  colourNames: true,
  // whether a theme with a thicker focus ring (Clear, Lantern) draws it, on every control and on a selected card
  thickFocus: true,
  // whether the panels are glass, which lets the board show through, blurred, in place of the theme's own surface: solid for
  // Clear and Lantern, raised for the rest
  glassPanels: false,
  // whether a raised look is drawn as hard matte rubber (matteFinish.ts)
  matte: true,
  // off, since a tiling compositor closes and places the window itself; on where Windows does neither (readSettings)
  winButtons: false,
  webAccess: false,
  caelestia: true,
  autoUpdate: true,
  myraName: '',
  myraCalm: 'lively',
  tbSize: 'm',
  dblNote: true,
  wLayers: true,
  wColors: true,
  wTray: true,
  wZoom: true,
  // whether a normal board's left side, or its right one with the toolbar, is folded into rails. A prototype board is always
  // folded, whatever these say. They are this computer's, kept with the other settings in its storage and never in a board,
  // as the layout of the widgets is: the room a screen has is a fact about the computer
  railL: false,
  railR: false,
  myra: 'golden',
  greet: true,
  // the grid's look, None included: there is no separate switch for it to disagree with
  gridShape: shape('dot'),
  // how far apart the grid's shapes sit at 100% zoom, in CSS pixels: one of GRID_SIZES (gridTile.ts)
  gridSize: DEFAULT_GRID,
  // whether cards tilt, as two answers: tilt for the themes that tilt them, tiltClear for those that sit them straight
  // (Clear, Lantern). The switch in Settings shows the one for the theme in use, and a stamp keeps its tilt either way
  tilt: true,
  tiltClear: false,
  cardStyle: cardStyle('flat'),
  splashCorner: splashCorner('top'),
  motion: true,
  keys: true,
  theme: 'system',
  // the colour theme for each mode: the name in tools/themes-css.ts's blocks, 'default' when it isn't one that exists
  lightTheme: 'default',
  darkTheme: 'default',
  chat: NORMAL,
  emoji: true,
  noteColor: 'random',
  snap: false,
  ai: true,
  mobbin: true,
  higgs: true,
  skipPlans: false,
  // whether selecting a screen opens the Pieces picker beside it; Pieces turns it off by hiding the picker, and on again
  autoPieces: true,
  chatKeep: 'board',
  cursor: '#f6b45e',
  fancyCursor: true,
  // the name tag beside Fenmyr's cursor; off leaves the pointer, hands and arrows without it
  cursorTag: true,
};
type Defaults = typeof DEFAULTS;

export const myraColors = (name: string) => MYRA_COLORS[name] ?? GOLDEN;
// the switches in Settings (data-set) and the choices (data-seg) name these
type Flag = { [K in keyof Defaults]: Defaults[K] extends boolean ? K : never }[keyof Defaults];
// how chatty she is, the grid's shape, the card style and the splash's corner have their own values, so they're set through their own checks
type Choice = Exclude<
  { [K in keyof Defaults]: Defaults[K] extends string ? K : never }[keyof Defaults],
  'chat' | 'gridShape' | 'cardStyle' | 'splashCorner'
>;
type Colors = Record<string, string>;

export type Settings = Defaults & {
  // the smallest height each panel was dragged to, by panel
  panelH: Record<string, number>;
  // colours chosen for light and dark mode, by name
  colors: { light: Colors; dark: Colors };
  name?: string;
  // the next wire starts like the last one touched: its weight and colour, its shape if that is straight or angled, and its
  // kind if that is flow or hierarchy
  wireStyle?: { w?: number; color?: string; bend?: 0; angled?: true; kind?: 'flow' | 'hierarchy' };
  /** `chosen` marks an order saved since the old bar order stopped being saved for a person who only switched tools. */
  toolbar?: { order: string[]; hidden: string[]; chosen?: true };
  micId?: string;
  camId?: string;
  camFlip?: boolean;
  // 'MM-DD'
  birthday?: string;
  // the channel a clone install follows, once someone has chosen one; until then it depends on the version (channelFor)
  updateChannel?: UpdateChannel;
  // the model and effort Myra's calls to Claude Code run on; unset leaves Claude Code on its own default
  myraModel?: ModelChoice;
  layout?: { left: string[]; right: string[] } | null;
};

export let settings: Settings;

export const myraHidden = () => settings.myraCalm === 'hidden';
/** Her colours are softened and she never moves by herself: calmest, and hidden after it. */
export const myraMuted = () => settings.myraCalm === 'calmest' || myraHidden();

const strings = (x: unknown) => (Array.isArray(x) ? x.filter(v => typeof v === 'string') : []);
function colorsIn(x: unknown): Colors {
  const out: Colors = {};
  if (isRecord(x)) for (const [k, v] of Object.entries(x)) if (typeof v === 'string') out[k] = v;
  return out;
}
function heightsIn(x: unknown) {
  const out: Record<string, number> = {};
  if (isRecord(x)) for (const [k, v] of Object.entries(x)) if (typeof v === 'number') out[k] = v;
  return out;
}

// What's saved is read back field by field: one of the wrong type falls back to its default rather than reaching the app.
export function readSettings(raw: unknown, platform: string): Settings {
  const saved = isRecord(raw) ? raw : {};
  const known: Record<string, unknown> = { ...DEFAULTS };
  for (const [k, v] of Object.entries(DEFAULTS)) if (typeof saved[k] === typeof v) known[k] = saved[k];
  const out: Settings = {
    ...DEFAULTS,
    ...Object.fromEntries(Object.entries(known)),
    panelH: heightsIn(saved.panelH),
    colors: isRecord(saved.colors)
      ? { light: colorsIn(saved.colors.light), dark: colorsIn(saved.colors.dark) }
      : { light: {}, dark: {} },
  };
  out.chat = isChat(saved.chat) ? saved.chat : NORMAL;
  // an older version kept the grid's switch apart from its shape and hid the grid whatever the shape was
  out.gridShape = saved.grid === false ? 'none' : isGridShape(saved.gridShape) ? saved.gridShape : DEFAULTS.gridShape;
  out.gridSize = nearestGridSize(saved.gridSize);
  out.cardStyle = isCardStyle(saved.cardStyle) ? saved.cardStyle : DEFAULTS.cardStyle;
  // an older version kept her character's switch apart from how lively she is
  out.myraCalm = saved.myraChar === false ? 'hidden' : isMyraLevel(saved.myraCalm) ? saved.myraCalm : DEFAULTS.myraCalm;
  out.splashCorner = isSplashCorner(saved.splashCorner) ? saved.splashCorner : DEFAULTS.splashCorner;
  if (typeof saved.winButtons !== 'boolean') out.winButtons = platform === 'windows';
  // Icon size had a Large, which no rule draws now: it opens as Default, with Default chosen
  if (saved.tbSize === 'l') out.tbSize = 'm';
  // Solid panels, off, was how Clear and Lantern got their glass; the choice that replaced it is Glass
  if (typeof saved.glassPanels !== 'boolean') out.glassPanels = saved.solidPanels === false;
  // Clear and Lantern's cards tilted where Loose, tilted cards was on and the older Straight cards switch was off
  if (typeof saved.tiltClear !== 'boolean') out.tiltClear = out.tilt && saved.straightCards === false;
  for (const k of ['name', 'micId', 'camId', 'birthday'] as const) if (typeof saved[k] === 'string') out[k] = saved[k];
  if (typeof saved.camFlip === 'boolean') out.camFlip = saved.camFlip;
  if (isUpdateChannel(saved.updateChannel)) out.updateChannel = saved.updateChannel;
  const myraModel = readModelChoice(saved.myraModel);
  if (myraModel) out.myraModel = myraModel;
  if (isRecord(saved.wireStyle)) {
    const { w, color, bend, angled, kind } = saved.wireStyle;
    out.wireStyle = {
      ...(typeof w === 'number' ? { w } : {}),
      ...(typeof color === 'string' ? { color } : {}),
      ...(bend === 0 ? { bend } : {}),
      ...(angled === true ? { angled } : {}),
      ...(kind === 'flow' || kind === 'hierarchy' ? { kind } : {}),
    };
  }
  if (isRecord(saved.toolbar))
    out.toolbar = {
      order: strings(saved.toolbar.order),
      hidden: strings(saved.toolbar.hidden),
      ...(saved.toolbar.chosen === true ? { chosen: true } : {}),
    };
  if (isRecord(saved.layout)) out.layout = { left: strings(saved.layout.left), right: strings(saved.layout.right) };
  return out;
}

const isFlag = (k: string): k is Flag => Object.hasOwn(DEFAULTS, k) && typeof Reflect.get(DEFAULTS, k) === 'boolean';
const isChoice = (k: string): k is Choice =>
  k !== 'chat' &&
  k !== 'gridShape' &&
  k !== 'cardStyle' &&
  k !== 'splashCorner' &&
  Object.hasOwn(DEFAULTS, k) &&
  typeof Reflect.get(DEFAULTS, k) === 'string';

export const flagOn = (k: string) => isFlag(k) && settings[k];
// the Panels choice is the one flag with two named sides: the theme's own surface, or glass
export const PANELS = { own: 'own', glass: 'glass' } as const;
export function setFlag(k: string, on: boolean) {
  if (isFlag(k)) settings[k] = on;
}
export function choiceOf(k: string) {
  if (k === 'chat') return settings.chat;
  if (k === 'cardStyle') return settings.cardStyle;
  if (k === 'splashCorner') return settings.splashCorner;
  if (k === 'panels') return settings.glassPanels ? PANELS.glass : PANELS.own;
  return isChoice(k) ? settings[k] : undefined;
}
export function setChoice(k: string, v: string) {
  if (k === 'chat') {
    if (isChat(v)) settings.chat = v;
  } else if (k === 'cardStyle') {
    if (isCardStyle(v)) settings.cardStyle = v;
  } else if (k === 'splashCorner') {
    if (isSplashCorner(v)) settings.splashCorner = v;
  } else if (k === 'panels') settings.glassPanels = v === PANELS.glass;
  else if (isChoice(k)) settings[k] = v;
}

export function keepSettings() {
  try {
    localStorage.setItem('fenmyr:settings', JSON.stringify(settings));
    // ignores on purpose: storage can be blocked or full; the settings hold until the app closes
  } catch {}
}

export const initSettings = () => loadSettings(Fenmyr.platform);
/** Reads the saved settings, for the system the page is on. */
export function loadSettings(platform: string) {
  let raw: unknown = {};
  try {
    raw = JSON.parse(localStorage.getItem('fenmyr:settings') || '{}');
    // ignores on purpose: storage can be blocked or hold something unreadable; the settings start at their defaults
  } catch {}
  settings = readSettings(raw, platform);
}
