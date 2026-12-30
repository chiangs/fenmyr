import { applyGridShape } from '../canvas/gridShape.ts';
import { COLOR_NAMES, COLORS, colorLabel } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { appState } from '../core/state.ts';
import { pokeGoos } from '../gooLoop.ts';
import { renderHint } from '../myra/chatWindow.ts';
import { goos } from '../myra/goos.ts';
import { railButton } from '../proto/rail.ts';
import { closestTo, htmlIn } from '../ui/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';
import { applyRails } from '../ui/rails.ts';
import { setSeg } from '../ui/seg.ts';
import { applyToolbar } from '../ui/toolbarConfig.ts';
import { useFont } from '../wireframe/tilt.ts';
import { applyTheme, themeFor } from './activeTheme.ts';
import { applyCardStyle } from './cardStyleChoice.ts';
import { applyColors, following } from './colors.ts';
import { applyMatteFinish } from './matteFinish.ts';
import { nameOwnPanels } from './panelsChoice.ts';
import { choiceOf, flagOn, MYRA_COLORS, myraColors, settings } from './settings.ts';
import { paintThemeNote, paintThemePicker, SETUP_THEMES } from './themePicker.ts';
import { GLASS_ON, RING_OFF } from './themes.ts';

type Side = { left: string[]; right: string[] };

// ---------- widgets snap into the left and right sidebars. Drag one by its title: little drop boxes show where it can go ----------
// the Boards panel is pinned at the top left (it's home to your boards and Settings), everything else can move
const WG_DEFAULT: Side = { left: ['layers', 'colors'], right: ['tray', 'zoom'] };

const WG_ALL = ['layers', 'colors', 'tray', 'zoom'];

const wgEl = (k: string) => (k === 'tray' ? $('tray') : document.querySelector(`.box[data-box="${k}"]`));

const wgKey = (el: Element) => (el.id === 'tray' ? 'tray' : el instanceof HTMLElement ? (el.dataset.box ?? '') : '');

function wgLayout() {
  // the saved layout, with anything missing (a new widget) added where it belongs by default
  const L = settings.layout || WG_DEFAULT,
    seen = new Set<string>(),
    clean = (side: keyof Side) => L[side].filter(k => WG_ALL.includes(k) && !seen.has(k) && seen.add(k));
  const out = { left: clean('left'), right: clean('right') };
  WG_ALL.forEach(k => {
    if (!seen.has(k)) (WG_DEFAULT.left.includes(k) ? out.left : out.right).push(k);
  });
  return out;
}

let wgLast = '';
// A prototype board has one column of widgets, on the left with the board: the right edge there is Myra's chat. The saved
// layout is left as it is, and comes back on the next normal board.
const onProto = () => document.body.classList.contains('proto');
function wgColumns(): Side {
  const L = wgLayout();
  return onProto() ? { left: [...L.left, ...L.right], right: [] } : L;
}
const layoutKey = () => JSON.stringify(wgColumns());

// a widget's button is in the rail of the column the widget is in, in the same order, whether that column is folded or not
function placeButtons() {
  const { left, right } = wgColumns();
  const put = (rail: HTMLElement, keys: string[], tipAt: string) => {
    for (const k of keys) {
      const b = railButton(k);
      if (!b) continue;
      // at the window's right edge a tooltip ends level with its button, as the toolbar's last column's do
      b.dataset.tipAt = tipAt;
      rail.append(b);
    }
  };
  put($('rail'), left, 'below-start');
  put($('railR'), right, 'below-end');
}

export function applyLayout() {
  const { left, right } = wgColumns(),
    key = layoutKey();
  if (key === wgLast) return;
  wgLast = key;
  const put = (col: HTMLElement, keys: string[]) =>
    keys.forEach(k => {
      const el = wgEl(k);
      if (el && !el.classList.contains('in-sheet')) col.appendChild(el);
    }); // a widget showing in a phone sheet goes home when the sheet closes
  put($('side'), left);
  put($('sideR'), right);
  placeButtons();
}

function wgDragStart(e: PointerEvent, el: HTMLElement) {
  // the widget itself lifts off the sidebar and follows the cursor, so you can see what you're holding
  const r0 = el.getBoundingClientRect(),
    gx = e.clientX - r0.left,
    gy = e.clientY - r0.top;
  Object.assign(el.style, {
    position: 'fixed',
    left: `${r0.left}px`,
    top: `${r0.top}px`,
    width: `${r0.width}px`,
    maxHeight: `${Math.min(r0.height, 320)}px`,
    overflow: 'hidden',
    zIndex: '400',
    pointerEvents: 'none',
    margin: '0',
  });
  const home = [el.parentNode, el.nextSibling];
  document.body.appendChild(el); // carried above both sidebars, not inside one
  el.classList.add('wg-lifted');
  document.body.classList.add('wg-arranging');
  const slots: HTMLElement[] = [];
  const columns: [HTMLElement, boolean][] = [
    [$('side'), true],
    [$('sideR'), false],
  ];
  columns.forEach(([col, pinned]) => {
    // a folded column shows only its rail, so it gets one box, under that, and what is dropped there is its last button
    const kids = [...col.children].filter(c => c.checkVisibility() && !c.classList.contains('rail'));
    kids.forEach((c, i) => {
      if (pinned && i === 0) return;
      const s = document.createElement('div');
      s.className = 'wg-slot';
      col.insertBefore(s, c);
      slots.push(s);
    });
    const s = document.createElement('div');
    s.className = 'wg-slot';
    col.appendChild(s);
    slots.push(s);
  });
  let pick: HTMLElement | null = null;
  const move = (ev: PointerEvent) => {
    el.style.left = `${ev.clientX - gx}px`;
    el.style.top = `${ev.clientY - gy}px`;
    let best: HTMLElement | null = null,
      bd = 1e9;
    for (const s of slots) {
      const r = s.getBoundingClientRect(),
        d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2));
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best !== pick) {
      pick?.classList.remove('on');
      pick = best;
      pick?.classList.add('on');
    }
  };
  const end = (drop: boolean) => {
    removeEventListener('keydown', esc, true);
    if (drop && pick) pick.parentNode?.insertBefore(el, pick);
    else home[0]?.insertBefore(el, home[1]?.parentNode === home[0] ? home[1] : null);
    slots.forEach(s => {
      s.remove();
    });
    for (const k of [
      'position',
      'left',
      'top',
      'width',
      'max-height',
      'overflow',
      'z-index',
      'pointer-events',
      'margin',
    ])
      el.style.removeProperty(k);
    el.classList.remove('wg-lifted');
    document.body.classList.remove('wg-arranging');
    if (drop && pick) {
      const keys = (col: HTMLElement) => [...col.children].map(wgKey).filter(k => WG_ALL.includes(k));
      settings.layout = { left: keys($('side')), right: keys($('sideR')) };
      // the widgets are where they were dropped, so only their buttons have to follow
      wgLast = layoutKey();
      placeButtons();
      applySettings();
    }
  };
  // a drag the system takes back puts the widget home, as Esc does
  const stop = dragLoop(e, { move, end: how => end(how === 'released') }),
    esc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        stop();
        end(false);
      }
    };
  addEventListener('keydown', esc, true);
  move(e);
}
// the switch in Settings that turns each widget off
const WIDGETS = [
  ['wLayers', 'layers'],
  ['wColors', 'colors'],
  ['wTray', 'tray'],
  ['wZoom', 'zoom'],
] as const;

export function applySettings() {
  queueMicrotask(() => applyColors());
  queueMicrotask(() => applyGridShape());
  queueMicrotask(() => applyToolbar());
  goos.forEach(g => {
    g.setColors(myraColors(settings.myra));
  });
  // widgets: the panels people can turn off (the Boards panel always stays: it holds their boards and Settings)
  // and their buttons with them
  for (const [key, k] of WIDGETS)
    for (const el of [wgEl(k), railButton(k)]) el?.classList.toggle('wg-off', !flagOn(key));
  for (const [sh, k] of [
    ['layers', 'wLayers'],
    ['tray', 'wTray'],
  ] as const)
    document.querySelector(`#hub [data-sheet="${sh}"]`)?.classList.toggle('wg-off', !flagOn(k));
  applyRails();
  queueMicrotask(() => applyLayout());
  const dark = following()
    ? appState.cae?.mode === 'dark'
    : settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('has-caelestia', !!appState.cae);
  document.body.classList.toggle('following-caelestia', following());
  // the font for text on the board (and in docs) that has no font of its own; Myra's glyph font stays first so ✦ is still a cloudberry
  {
    const df = (settings.defaultFont || '').trim().replace(/"/g, '');
    if (df)
      document.documentElement.style.setProperty(
        '--board-font',
        `"Myra Mark", "${df}", "Figtree", system-ui, sans-serif`,
      );
    else document.documentElement.style.removeProperty('--board-font');
    queueMicrotask(() => {
      if (df) useFont(df);
      const b = $('defaultFontBtn');
      if (b) {
        b.textContent = df || 'Figtree';
        b.style.fontFamily = df ? `"${df}", "Figtree", system-ui, sans-serif` : '';
      }
    });
  }
  document.body.classList.toggle('icons-duo', settings.iconStyle === 'duotone');
  document.body.classList.toggle('no-colour-names', !settings.colourNames);
  document.body.classList.toggle(RING_OFF, !settings.thickFocus);
  document.body.classList.toggle(GLASS_ON, settings.glassPanels);
  // the accessibility options are the ones the theme in use offers, so a theme without any has no section
  const offered = themeFor(dark ? 'dark' : 'light');
  $('setAccess').hidden = !(offered?.labels || offered?.ring);
  // the one tilt switch stands for the answer of the theme in use, and says what that theme does
  const straight = offered?.straight === true,
    tiltKey = straight ? 'tiltClear' : 'tilt';
  $('tiltSwitch').dataset.set = tiltKey;
  $('tiltWords').textContent = straight
    ? 'This theme sits cards straight unless this is on. A stamp keeps its tilt.'
    : 'Off sits every card straight. A stamp keeps its tilt.';
  document.body.classList.toggle('neat', !settings[tiltKey]);
  // the first panels choice is the theme's own surface; a name that is no theme is Default, which is raised
  nameOwnPanels(offered?.surface ?? 'raised');
  applyCardStyle(offered?.surface ?? 'raised');
  applyMatteFinish(offered?.surface ?? 'raised');
  document.body.classList.toggle('dark', dark);
  applyTheme(dark ? 'dark' : 'light');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  paintThemePicker($('themePick'));
  paintThemePicker($('obThemes'), SETUP_THEMES);
  paintThemeNote();
  for (const g of htmlIn(document, '.seg[data-seg]')) setSeg(g, choiceOf(g.dataset.seg ?? '') ?? null);
  const randomOn = settings.noteColor === 'random' ? 'on' : '',
    noteColor = (n: string) => {
      const label = colorLabel(n),
        hex = COLORS[n],
        on = settings.noteColor === n ? 'on' : '';
      return (
        `<button data-nc="${n}" data-tip="${label}" aria-label="${label}" ` +
        `style="background:${hex}" class="${on}"></button>`
      );
    };
  $('noteColors').innerHTML =
    `<button data-nc="random" class="rand ${randomOn}" ` +
    'data-tip="A random colour" aria-label="A random colour"></button>' +
    COLOR_NAMES.map(noteColor).join('');
  // Myra's name, how lively she is, and whether her character shows
  const mn = (settings.myraName || '').trim() || 'Myra';
  window.myraName = mn;
  for (const id of ['mName', 'mcHeadName', 'coachName']) {
    const el = document.getElementById(id);
    if (el) el.textContent = mn;
  }
  renderHint();
  const bs = $('mBubble')?.querySelector('small');
  if (bs) bs.textContent = mn.toLowerCase();
  for (const el of htmlIn(document, '[data-mname]')) el.textContent = (el.dataset.mname ?? '').replace('{name}', mn);
  const nameIn = document.getElementById('myraNameIn');
  if (nameIn instanceof HTMLInputElement && document.activeElement !== nameIn) nameIn.value = settings.myraName || '';
  window.myraCalm = settings.myraCalm !== 'lively';
  document.body.classList.toggle('myra-calm', window.myraCalm);
  window.myraMuted = settings.myraCalm === 'calmest';
  goos.forEach(gg => {
    gg.draw();
  });
  // a Myra at rest wakes now to move or rest as her new setting says, wherever she is, in the chat's header too
  pokeGoos();
  document.body.classList.toggle('myra-hidden', settings.myraChar === false);
  document.body.classList.toggle('calm', !settings.motion);
  $('keys').classList.toggle('hide', !settings.keys);
  document.documentElement.classList.toggle('no-win-buttons', settings.winButtons === false); // tiling compositors place the window themselves
  $('obMyra').innerHTML = $('myraColors').innerHTML = Object.entries(MYRA_COLORS)
    .map(([n, c]) => {
      const label = colorLabel(n),
        on = settings.myra === n ? 'on' : '';
      return (
        `<button data-mc="${n}" data-tip="${label}" aria-label="${label}" ` +
        `style="background:${c.B}" class="${on}"></button>`
      );
    })
    .join('');
  for (const t of document.querySelectorAll('[data-set]'))
    if (t instanceof HTMLInputElement) {
      t.checked = !!flagOn(t.dataset.set ?? '');
      // the name tag is part of Fenmyr's cursor, so there is none to choose while the system's cursor is used
      t.disabled = t.dataset.set === 'cursorTag' && !settings.fancyCursor;
    }
  try {
    localStorage.setItem('fenmyr:settings', JSON.stringify(settings));
    // ignores on purpose: storage can be blocked or full; the settings hold until the app closes
  } catch (_e) {}
}
export function initWidgets() {
  document.addEventListener(
    'pointerdown',
    e => {
      const h = closestTo(e.target, '.side .box > header, .side #tray .tray-head');
      if (!h || e.button !== 0 || e.pointerType === 'touch' || closestTo(e.target, 'button, input, .brand')) return;
      // a prototype board has one column, so there is no other side to drag to
      if (onProto()) return;
      const el = h.parentElement;
      // a widget open from a rail is a popup, which stays put
      if (!el || el.dataset.box === 'boards' || el.classList.contains('rail-pop')) return;
      const x0 = e.clientX,
        y0 = e.clientY;
      const stop = dragLoop(e, {
        move: ev => {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
          stop();
          wgDragStart(ev, el);
        },
      });
    },
    true,
  );
}
