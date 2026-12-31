import { cornersOf, labelOf, typesWith } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { COLLECTION_COLOURS, parentOf } from '../cards/collection.ts';
import { layoutAll } from '../cards/kanban.ts';
import { wireLinkInput } from '../cards/links.ts';
import { spEmbed } from '../cards/spotify.ts';
import { COLORS, colorLabel, find } from '../core/base.ts';
import { cardsEl } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { dueChip, dueRow } from '../features/due.ts';
import { isDim } from '../features/focus.ts';
import { edgeTags } from '../features/tags.ts';
import { mini } from '../library/homeTiles.ts';
import { fitVoiceMemo } from '../media/audio.ts';
import { setupVideo } from '../media/video.ts';
import { wireLayers } from '../panels/layerEvents.ts';
import { layersSoon } from '../panels/layers.ts';
import { calledAs } from '../richtext/render.ts';
import { fsMul, SIZED } from '../selbar/textSize.ts';
import { applyColors } from '../settings/colors.ts';
import { nudge } from '../ui/away.ts';
import { cardEl, esc, oneIn } from '../ui/dom.ts';
import { tabsSoon } from '../wireframe/sectionTabs.ts';
import { useFont } from '../wireframe/tilt.ts';
import { styleWF, WF } from '../wireframe/wireframes.ts';
import { inner } from './cardMarkup.ts';
import { groundsSoon } from './grounds.ts';
import { cardDrawn, forgetCards } from './offView.ts';
import { renderTray } from './tray.ts';
import { unknownCard } from './unknownCard.ts';
import { applyView } from './view.ts';
import { waitMark } from './waitMarks.ts';
import { renderWires } from './wires.ts';

// ---------- rendering ----------

// which cards can be tilted by hand: everything except the things that hold other things (sections, screens, collections) and wireframe pieces (they rotate their own way)
const NO_TILT = typesWith('noTilt');
// the cards Settings' Card style draws (Flat, Raised or Splash), which web/style.css reads as `.styled`
const STYLED = typesWith('styled');
// and the ones it gives only its shade, `.shaded`
const SHADED = typesWith('shaded');
export const TILTS = (c: Card) => !NO_TILT.includes(c.type);
// strokes: boxes and screens get a border (solid or dashed); titles, wireframe text and icons get an outline around the letters
const STROKABLE = typesWith('strokable');
export const STROKE_TEXT = ['bigTitle', 'text', 'icon'];

export const canStroke = (c: Card) => STROKABLE.includes(c.type) && !(c.type === 'shape' && c.shape === 'line');

// boxes and screens: the line is drawn (an SVG rect) so it can be solid, dashed or dotted with your own dash length and gap, like Figma
export const skStyle = (c: { sdash?: boolean | string }) => (c.sdash === true ? 'dash' : c.sdash || 'solid');

export function applyStroke(c: Card, el: HTMLElement) {
  if (c.type === 'bigTitle') {
    const t = oneIn(el, '.text');
    if (t) t.style.color = c.tc && c.tc !== 'none' ? c.tc : '';
  } // a title's own text color (applied after its text is drawn)
  if (!canStroke(c)) return;
  const on = !!(c.stroke && (c.sw ?? 0) > 0);
  el.classList.toggle('has-stroke', on);
  if (on) {
    el.style.setProperty('--sk', c.stroke ?? '');
    el.style.setProperty('--skw', `${c.sw}px`);
  } else {
    el.style.removeProperty('--sk');
    el.style.removeProperty('--skw');
  }
  if (c.type !== 'box' && c.type !== 'screen') return;
  let svg = el.querySelector(':scope > .sk-svg');
  if (!on) {
    svg?.remove();
    return;
  }
  if (!svg) {
    el.insertAdjacentHTML(
      'beforeend',
      '<svg class="sk-svg" aria-hidden="true"><rect x="0" y="0" width="100%" height="100%"/></svg>',
    );
    svg = el.querySelector(':scope > .sk-svg');
  }
  const st = skStyle(c),
    w = c.sw ?? 0,
    r = Math.max(0, (c.type === 'screen' ? (c.radius ?? 0) : c.radius || 0) - w / 2),
    rect = svg?.firstElementChild;
  if (!rect) return;
  rect.setAttribute('rx', String(r));
  rect.setAttribute('ry', String(r));
  rect.setAttribute('stroke', c.stroke ?? '');
  rect.setAttribute('stroke-width', String(w));
  rect.setAttribute(
    'stroke-dasharray',
    st === 'dash' ? `${c.dl ?? 8} ${c.dg ?? 6}` : st === 'dot' ? `0 ${(c.dg ?? 6) + w}` : 'none',
  );
  rect.setAttribute('stroke-linecap', st === 'dot' ? 'round' : c.cap === 'round' ? 'round' : 'butt');
}

// the most of what calls a card that its accessible name carries, as a card's name in a download does (cardName)
const NAME_MAX = 60;

/** The card's accessible name, in every theme: what it is and, when it has a colour, the colour's name, so a person who
 *  can't see the colour gets the cue the printed label gives, then what calls it (a note's title, else its first line),
 *  so Tab says which card it reached. Typing in the card renames it, so it is named again when the typing ends. */
export function nameCard(el: HTMLElement, c: Card) {
  const named = c.color && COLORS[c.color] ? c.color : '',
    what = named ? `${labelOf(c.type)}, ${colorLabel(named)}` : labelOf(c.type),
    called = calledAs(c).split('\n')[0]?.trim() ?? '',
    short = called.length > NAME_MAX ? `${called.slice(0, NAME_MAX - 1).trimEnd()}…` : called;
  el.setAttribute('aria-label', short ? `${what}: ${short}` : what);
}

export const titleW = (c: Card) => (c.type === 'bigTitle' && !c.fixedW ? 'max-content' : `${c.w}px`);

export function renderCard(c: Card, pop?: boolean) {
  let el = cardEl(c.id);
  if (!el) {
    el = document.createElement('div');
    el.dataset.id = c.id;
    // every card is a stop for Tab, in stacking order, from the back (canvas/cardFocus.ts)
    el.tabIndex = 0;
    cardsEl.appendChild(el);
    if (pop) el.classList.add('pop');
  }
  return paintCard(el, c, pop);
}

/** Draws `c` into `el`, which needn't be on the board: a plan's preview measures a card this way before it lands. */
export function paintCard(el: HTMLElement, c: Card, pop?: boolean) {
  nudge();
  el.className =
    `card ${c.type}` +
    (STYLED.includes(c.type) ? ' styled' : '') +
    (SHADED.includes(c.type) ? ' shaded' : '') +
    (session.sel.has(c.id) ? ' sel' : '') +
    (isDim(c) ? ' dim' : '') +
    (find.cur === c.id ? ' find-cur' : '') +
    (pop ? ' pop' : '');
  cardDrawn(el, c.id);
  Object.assign(el.style, {
    left: `${c.x}px`,
    top: `${c.y}px`,
    width: titleW(c),
    height: c.type === 'bigTitle' ? 'auto' : `${c.h}px`,
  });
  el.classList.toggle('ly-off', !!c.hidden);
  el.classList.toggle('ly-lock', !!c.locked);
  el.classList.toggle('look-sketch', c.type === 'section' && c.look === 'sketch');
  el.classList.toggle('ink-hi', c.type === 'drawing' && c.pen === 'hi');
  el.classList.toggle('fixedw', !!c.fixedW);
  applyStroke(c, el);
  if (c.type === 'bigTitle' || c.type === 'text')
    el.classList.toggle('no-fill', (c.type === 'bigTitle' ? c.tc : c.color) === 'none');
  if (SIZED.includes(c.type)) {
    el.style.setProperty('--ta', c.align || 'left');
    el.style.setProperty(
      '--tt',
      c.tcase === 'upper'
        ? 'uppercase'
        : c.tcase === 'lower'
          ? 'lowercase'
          : c.tcase === 'title'
            ? 'capitalize'
            : 'none',
    ); // Case: how the words show (what you typed stays as typed)
    if (c.lh != null) el.style.setProperty('--lh', String(c.lh));
    else el.style.removeProperty('--lh');
    el.classList.toggle('has-lh', c.lh != null);
    if (c.ls != null) el.style.setProperty('--ls', `${c.ls / 100}em`);
    else el.style.removeProperty('--ls');
    el.classList.toggle('has-ls', c.ls != null);
  }
  if (c.type === 'bigTitle')
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      if (!c.fixedW && el.offsetWidth) c.w = el.offsetWidth;
      if (el.offsetHeight) c.h = el.offsetHeight;
    });
  el.style.setProperty('--tilt', `${c.type === 'stamp' && !c.tilted ? 0 : c.r}deg`);
  // a card colour follows the mode (dimmer in dark mode); a card without one, like a wireframe screen, stays white, but a video's
  // strip and transcript are filled with it under light words in dark mode, so it follows the mode too
  const named = c.color && COLORS[c.color] ? c.color : '',
    bare = c.type === 'video' ? 'var(--m-vd-paper)' : 'var(--snow)';
  el.style.setProperty('--fill', named ? `var(--card-${named})` : bare);
  el.classList.add(`c-${named || 'white'}`);
  // the colour's name, which a theme that prints it on the card (--colour-label) draws from here
  if (named) el.style.setProperty('--colour-name', JSON.stringify(colorLabel(named)));
  else el.style.removeProperty('--colour-name');
  el.setAttribute('role', 'group');
  nameCard(el, c);
  if (c.type === 'colour') el.style.setProperty('--hex', c.hex);
  el.style.setProperty('--fs', String(fsMul(c)));
  el.classList.toggle('has-font', !!c.font && SIZED.includes(c.type));
  if (c.font && SIZED.includes(c.type)) {
    el.style.setProperty('--cf', `"${String(c.font).replace(/"/g, '')}"`);
    useFont(c.font);
  } else el.style.removeProperty('--cf');
  for (const k of ['bold', 'italic', 'under', 'strike'] as const) {
    el.classList.toggle(`t-${k}`, c[k] === true);
    el.classList.toggle(`t-no${k}`, c[k] === false);
  }
  if (c.type === 'voiceMemo') {
    el.classList.toggle('paused', !!c.paused);
    if (!c.rec) requestAnimationFrame(() => fitVoiceMemo(c, el));
  }
  if (c.type === 'stamp') {
    el.style.setProperty('--sz', `${c.w}px`);
    if (c.mv) el.classList.add(`mv-${c.mv}`);
  }
  if (c.type === 'link') el.classList.toggle('compact', !c.url || !c.image);
  if (c.type === 'canvas' && c.board)
    void mini(c.board).then(svg => {
      const p = el.querySelector('.cv-prev');
      if (p && svg) p.innerHTML = svg;
    });
  if (c.type === 'link' && !c.url) setTimeout(() => wireLinkInput(c), 0);
  if (c.type === 'collection') {
    const t = (c.color && COLLECTION_COLOURS[c.color]) || COLLECTION_COLOURS.pink;
    el.style.setProperty('--chead', t?.[0] ?? '');
    el.style.setProperty('--cframe', t?.[1] ?? '');
    el.classList.toggle('nohead', c.head === false);
    el.classList.toggle('kanban', !!c.kanban);
    el.style.height = `${c.h}px`;
  } else if (parentOf(c.id)) el.classList.add('inside');
  if (c.type === 'spotify') {
    const fr = el.querySelector('.sp-frame');
    if (fr instanceof HTMLElement && fr.dataset.src === spEmbed(c)) {
      const t = el.querySelector('.sp-head span');
      if (t) t.textContent = c.title || 'Spotify';
      const labelEl = el.querySelector(':scope > .card-label');
      if (labelEl) labelEl.textContent = c.label || '';
      if (!!labelEl === !!c.label) return waitMark(lockMark(el, c), c.id);
    }
  }
  const body = c.type === 'unknown' ? unknownCard(c) : inner(c),
    labelText = esc(c.label),
    label = c.label ? `<div class="card-label">${labelText}</div>` : '',
    due = dueChip(c),
    dueIn = dueRow(c),
    content = dueIn ? 'card-content with-due' : 'card-content',
    addTag = edgeTags(c),
    tilt = TILTS(c) ? '<i class="rot-h" data-tip="Drag to tilt" aria-label="Drag to tilt"></i>' : '';
  el.innerHTML = `<div class="card-paper"></div><div class="${content}">${body}${dueIn}</div>${label}${due}${addTag}<div class="knob"></div><div class="handle"></div>${tilt}`;
  if (c.type === 'video') setupVideo(c, el);
  if (WF.includes(c.type))
    styleWF(c, el); // after the insides exist
  else applyStroke(c, el);
  if (c.type === 'image') el.style.setProperty('--img-r', `${c.radius ?? cornersOf('image') ?? 0}px`);
  if (c.type === 'section') tabsSoon();
  return waitMark(lockMark(el, c), c.id);
}

// the small lock a locked card shows when it's hovered or selected, so people see why it won't move; it sits outside the
// markup above, which a Spotify card keeps while its embed plays
function lockMark(el: HTMLElement, c: Card) {
  const mark = el.querySelector(':scope > .lock-mark');
  if (!c.locked) mark?.remove();
  else if (!mark) {
    const icon = Icon('lock');
    el.insertAdjacentHTML('beforeend', `<i class="lock-mark">${icon}</i>`);
  }
  return el;
}

// a card on a screen always sits above its screen in the stack (older boards could have them the other way round, which didn't show while screens were pinned to the back)
function keepOnScreens() {
  const at = new Map(session.board.cards.map((c, i) => [c.id, i]));
  const before = (c: Card) => {
    const screen = c.onFrame ? at.get(c.onFrame) : undefined;
    return screen !== undefined && (at.get(c.id) ?? 0) < screen;
  };
  if (!session.board.cards.some(before)) return;
  const kids = new Map<string, Card[]>();
  session.board.cards.forEach(c => {
    if (c.onFrame && before(c)) kids.set(c.onFrame, [...(kids.get(c.onFrame) ?? []), c]);
  });
  const moving = new Set([...kids.values()].flat()),
    out: Card[] = [];
  session.board.cards.forEach(c => {
    if (moving.has(c)) return;
    out.push(c);
    (kids.get(c.id) || []).forEach(k => {
      out.push(k);
    });
  });
  session.board.cards = out;
}

export function renderAll() {
  keepOnScreens();
  wireLayers();
  layersSoon();
  applyColors();
  forgetCards();
  cardsEl.innerHTML = '';
  session.board.cards
    .filter(c => c.type === 'collection')
    .forEach(c => {
      renderCard(c);
    });
  session.board.cards
    .filter(c => c.type !== 'collection')
    .forEach(c => {
      renderCard(c);
    });
  layoutAll();
  groundsSoon();
  renderWires();
  renderTray();
  applyView();
}
