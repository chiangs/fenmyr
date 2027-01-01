import type { UsageTotals } from '../../shared/ops.ts';
import { checkUpdate } from '../app/updates.ts';
import { selectOnly } from '../canvas/selection.ts';
import { $ } from '../core/dom.ts';
import { appState, byId, session } from '../core/state.ts';
import { devName, openMedia } from '../media/devices.ts';
import { camOff, camOn, cams } from '../media/video.ts';
import { paintBd } from '../myra/birthday.ts';
import { showConnections } from '../myra/helpers.ts';
import { renderGitSetup } from '../repo/setup.ts';
import { lookChanged } from '../selbar/panel.ts';
import { placing, stopPlacing } from '../tools/place.ts';
import { luminance, mixHex, readableShade } from '../ui/color.ts';
import { child, closestTo, elementById, esc, htmlIn } from '../ui/dom.ts';
import { PRESETS } from '../ui/palette.ts';
import { setSeg } from '../ui/seg.ts';
import { renderTbList } from '../ui/toolbarConfig.ts';
import { renderVaults } from '../vault/vaults.ts';
import { caelestiaFor, themeFor } from './activeTheme.ts';
import { boardsSaved } from './boardsSaved.ts';
import { holdTags, myCur, paintCursor } from './cursor.ts';
import { accentOver, NON_TEXT } from './derive.ts';
import { MYRA_VARS, myraPaint } from './myraPaint.ts';
import { applyPanelH, fitSides, heightGrip, panelMin } from './panelHeights.ts';
import { myraColors, myraMuted, settings } from './settings.ts';
import { emptySettingsField } from './settingsField.ts';
import { renderShortcutList } from './shortcutList.ts';
import { CARD_VAR_NAMES, cardVars, type Mode } from './themes.ts';
import { CSS_VARS } from './themeVars.ts';
import { renderWhisper } from './whisper.ts';
import { applySettings } from './widgets.ts';

export const htmlOrNull = (el: Element | null) => (el instanceof HTMLElement ? el : null);

// ---------- your colors: the board, its dots, the panels and the accent, set per light/dark; one board can also have its own background ----------
const defaultsOf = (mode: Mode): Record<string, string> => {
  const t = themeFor(mode)?.tokens;
  return t ? { bg: t.bg, dot: t.dot, panel: t.panel, accent: t.accent } : {};
};

const modeName = (): Mode => (document.body.classList.contains('dark') ? 'dark' : 'light');

export const following = () => !!(settings.caelestia && appState.cae);

export const myColors = (): Record<string, string> => {
  const cae = caelestiaFor(modeName());
  if (cae) return { bg: cae.bg, dot: cae.dot, panel: cae.panel, accent: cae.accent };
  return settings.colors[modeName()];
};

const boardBg = () => (typeof session.board?.bg === 'string' ? session.board.bg : '');
export const colorOf = (k: string) => (k === 'bg' && boardBg()) || myColors()[k] || defaultsOf(modeName())[k] || '';

// every variable a theme sets, which Follow Caelestia can set inline on <body> over it
const THEME_VARS = [...Object.values(CSS_VARS), ...CARD_VAR_NAMES];
// what a colour of the person's own for the accent sets on <body>, and what putting the theme's back takes off
const OWN_ACCENT = [
  '--pink-deep',
  '--pink',
  '--blush',
  '--accent-text',
  '--accent-mark',
  '--accent-glow',
  '--accent-dim',
  '--on-accent',
];

export function applyColors() {
  const B = document.body.style,
    mine = myColors(),
    bg = colorOf('bg'),
    darkBg = luminance(bg) < 0.2;
  for (const name of THEME_VARS) B.removeProperty(name);
  B.setProperty('--board', bg);
  if (mine.dot) B.setProperty('--dot', mine.dot);
  else if (darkBg !== (modeName() === 'dark')) B.setProperty('--dot', mixHex(bg, darkBg ? '#ffffff' : '#000000', 0.13));
  else B.removeProperty('--dot');
  document.body.classList.toggle('tint-panels', !!mine.panel);
  if (mine.panel) B.setProperty('--panel', mine.panel);
  else B.removeProperty('--panel');
  document.body.classList.toggle('panel-dark', !!mine.panel && luminance(mine.panel) < 0.2);
  const theme = themeFor(modeName()),
    warn = document.getElementById('accentWarn');
  // a panel of your own is the ground a text field's edge has to hold 3:1 against, so it is worked out again for it
  if (mine.panel && theme)
    B.setProperty('--field-edge', readableShade(theme.tokens.border, [mine.panel], NON_TEXT[theme.target]));
  if (mine.accent && theme) {
    const t = theme.tokens,
      over = accentOver(t, theme.target, mine.accent);
    B.setProperty('--pink-deep', mine.accent);
    B.setProperty('--pink', mixHex(mine.accent, t.snow, 0.3));
    B.setProperty('--blush', mixHex(mine.accent, modeName() === 'dark' ? t.panel : t.snow, 0.82));
    B.setProperty('--accent-text', over.accentText);
    B.setProperty('--accent-mark', over.accentMark);
    B.setProperty('--accent-glow', over.accentGlow);
    B.setProperty('--accent-dim', over.accentDim);
    B.setProperty('--on-accent', over.onAccent);
    if (warn) warn.hidden = over.reads;
  } else {
    for (const v of OWN_ACCENT) B.removeProperty(v);
    if (warn) warn.hidden = true;
  }
  // Follow Caelestia: the scheme's colours are on <body> over the theme's, and gone again when it is off
  const cae = caelestiaFor(modeName());
  if (cae) {
    for (const [key, name] of Object.entries(CSS_VARS)) B.setProperty(name, String(Reflect.get(cae, key)));
    for (const [key, card] of Object.entries(cae.cards)) for (const [n, v] of cardVars(key, card)) B.setProperty(n, v);
  }
  document.body.classList.toggle('board-dark', darkBg);
  document.body.classList.toggle('board-light', !darkBg && modeName() === 'dark');
  for (const b of htmlIn(document, '[data-col]'))
    b.style.setProperty('--chip', b.dataset.col === 'cursor' ? settings.cursor : colorOf(b.dataset.col ?? ''));
  const reset = document.getElementById('colReset');
  if (reset) reset.hidden = !Object.keys(mine).length;
  // her colour as variables, worked out for the theme's contrast target and softened under calmest and hidden
  const paint = myraPaint(myraColors(settings.myra), theme?.target ?? 'aa', myraMuted());
  B.setProperty(MYRA_VARS.myra, paint.myra);
  B.setProperty(MYRA_VARS.light, paint.light);
  B.setProperty(MYRA_VARS.deep, paint.deep);
  B.setProperty(MYRA_VARS.onLight, paint.onLight);
  B.setProperty(MYRA_VARS.onMyra, paint.onMyra);
  paintCursor();
  // settings: name, cursor colors and the little preview
  const nameIn = document.getElementById('setName');
  if (nameIn instanceof HTMLInputElement && document.activeElement !== nameIn) nameIn.value = settings.name || '';
  paintBd();
  const cursors = PRESETS.cursor ?? [],
    swatches = document.getElementById('curColors');
  if (swatches) {
    const anyOn = cursors.includes(settings.cursor) ? '' : ' on',
      swatch = (h: string) => {
        const name = h.toUpperCase(),
          on = settings.cursor === h ? 'on' : '';
        return (
          `<button data-cc="${h}" data-tip="${name}" aria-label="${name}" ` +
          `style="background:${h}" class="${on}"></button>`
        );
      };
    const dots = cursors.map(swatch).join('');
    swatches.innerHTML =
      `${dots}<button class="rand${anyOn}" data-col="cursor" ` +
      'data-tip="Any colour" aria-label="Any colour"></button>';
  }
  const pv = document.querySelector('#curPrev .mcur');
  if (pv instanceof HTMLElement) {
    pv.innerHTML = myCur.innerHTML;
    pv.setAttribute('style', myCur.getAttribute('style') || '');
    pv.style.transform = '';
    pv.classList.toggle('named', myCur.classList.contains('named'));
    holdTags();
  }
  // every look is applied here, after applySettings has set the theme, light or dark and the panels, and this the panel colour
  // and Caelestia: a selection bar of several rows is drawn along its outline from the look's own shadow
  lookChanged();
}

// Settings → General → Camera & microphone: the same choice the little menus on video and memo cards make
async function fillDevices() {
  let list: MediaDeviceInfo[] = [];
  try {
    list = await navigator.mediaDevices.enumerateDevices();
    // ignores on purpose: a list that can't be read shows no devices
  } catch {}
  const named = list.some(d => d.label); // names only show once Myra has been allowed to use them
  $('devAllow').hidden = named || !navigator.mediaDevices;
  const pickers: [id: string, kind: MediaDeviceKind, key: 'camId' | 'micId', title: string][] = [
    ['devCam', 'videoinput', 'camId', 'Camera'],
    ['devMic', 'audioinput', 'micId', 'Microphone'],
  ];
  for (const [id, kind, key, title] of pickers) {
    const sel = elementById(id, HTMLSelectElement),
      ds = list.filter(
        d => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications',
      );
    const kindName = title.toLowerCase(),
      option = (d: MediaDeviceInfo, i: number) => {
        const value = esc(d.deviceId),
          name = esc(devName(d, `${title} ${i + 1}`));
        return `<option value="${value}">${name}</option>`;
      };
    const options = ds.map(option).join('');
    sel.innerHTML = `<option value="">Default ${kindName}</option>${options}`;
    sel.value = ds.some(d => d.deviceId === settings[key]) ? (settings[key] ?? '') : '';
    sel.disabled = !ds.length && named;
    sel.onchange = () => {
      if (sel.value) settings[key] = sel.value;
      else delete settings[key];
      applySettings();
      if (key === 'micId' && appState.warm) {
        appState.warm.getTracks().forEach(t => {
          t.stop();
        });
        appState.warm = null;
      }
      [...cams.keys()].forEach(cid => {
        const c = byId(cid);
        camOff(cid);
        if (c?.type === 'video') void camOn(c);
      });
    };
  }
}

export const closeSettings = () => $('settings').classList.remove('on');

// settings tabs: one topic at a time, so it isn't one long scroll
export function setTab(t: string) {
  setSeg($('setTabs'), t);
  for (const sec of htmlIn($('settings'), '.set-body section[data-tab]'))
    sec.classList.toggle('tab-off', sec.dataset.tab !== t);
  child($('settings'), '.set-body').scrollTop = 0;
  // what a tab shows is drawn when it opens, however it was reached
  if (t === 'connections') {
    void showUsage();
    if (Fenmyr.native) {
      void renderGitSetup();
      void renderWhisper();
      void renderVaults();
    }
  }
  if (t === 'layout') renderTbList();
  if (t === 'board') renderShortcutList();
}

/** Opens Settings at a tab, and draws the eye to a row or a section there (.look-here in style.css). One that the tab draws as it opens is given as a function. */
export function openSettingsAt(t: string, at?: Element | null | (() => Element | null | undefined)) {
  if (!$('settings').classList.contains('on')) $('gearBtn').click();
  emptySettingsField();
  setTab(t);
  const row = typeof at === 'function' ? at() : at;
  if (!(row instanceof HTMLElement)) return null;
  row.classList.add('look-here');
  // the glow's own end, not one from a switch inside the row
  row.onanimationend = e => e.target === row && row.classList.remove('look-here');
  row.scrollIntoView({ block: row.localName === 'section' ? 'start' : 'center' });
  return row;
}

// panel heights: drag the little bar at the bottom of your boards list, Layers or Unsorted (double-click it to go back to automatic). Layers always keeps at least one row showing
export const PANELS: Record<string, () => HTMLElement | null> = {
  boards: () => $('boards'),
  layers: () => $('layers'),
  tray: () => $('trayList'),
};
// Claude usage (desktop app): Myra's own tally, plus a door to the plan limits page
const kTok = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n));

const usLine = (u: UsageTotals | undefined) =>
  !u?.asks ? 'No asks yet' : `${u.asks} ask${u.asks === 1 ? '' : 's'} · ${kTok(u.tokensIn + u.tokensOut)} tokens`;

async function showUsage() {
  if (!Fenmyr.native) return;
  let u = null;
  try {
    u = await Fenmyr.usage();
    // ignores on purpose: the usage lines stay as they were, and the host logs a call that fails
  } catch (_e) {}
  if (!u) return;
  $('usToday').textContent = usLine(u.today);
  $('usWeek').textContent = usLine(u.week);
  $('usAll').textContent = usLine(u.all);
  $('usNote').textContent = `${
    u.week.cost >= 0.01
      ? `About $${u.week.cost.toFixed(2)} this week if you paid per request (on a Pro or Max plan you don't). `
      : ''
  }Just Myra's share, counted on this computer. Your plan's limits cover everything you do with Claude.`;
}
export function initColours() {
  // Settings → Appearance → Follow Caelestia: the desktop's Material You scheme (from the host, live) stands in for your own colors
  appState.cae = null;

  const nameIn = elementById('setName', HTMLInputElement);
  nameIn.oninput = () => {
    settings.name = nameIn.value.trim().slice(0, 24);
    applySettings();
  };

  // typing a name triggers no shortcut, but Esc still closes Settings
  $('setName').onkeydown = e => {
    if (e.key !== 'Escape') e.stopPropagation();
  };

  $('curColors').onclick = e => {
    const b = closestTo(e.target, '[data-cc]');
    if (b) {
      settings.cursor = b.dataset.cc ?? settings.cursor;
      applySettings();
    }
  };

  $('colReset').onclick = () => {
    settings.colors[modeName()] = {};
    applySettings();
  };

  $('devAllow').onclick = async () => {
    try {
      const st = await openMedia(true);
      st.getTracks().forEach(t => {
        t.stop();
      });
    } catch (_e) {
      try {
        const st = await openMedia(false);
        st.getTracks().forEach(t => {
          t.stop();
        });
        // ignores on purpose: the list below shows what the person allowed, so a refusal is already on screen
      } catch (_e2) {}
    }
    void fillDevices();
  };

  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    if ($('settings').classList.contains('on')) void fillDevices();
  });

  $('gearBtn').onclick = e => {
    e.stopPropagation();
    void fillDevices();
    void showConnections(true); // always a fresh look at Claude's connections
    // Check again is there only while whisper.cpp is missing, so reopening Settings is how a found one is looked at again
    if (Fenmyr.native) void renderWhisper();
    if (placing) stopPlacing();
    if (session.sel.size) selectOnly([]);
    void checkUpdate();
    void showUsage();
    $('boardCount').textContent = boardsSaved(appState.boardList.length);
    void showConnections(true);
    $('settings').classList.add('on');
  };
  // a saved height is a wish: on a short window the panel shrinks to fit instead of spilling out of its column
  Object.entries(PANELS).forEach(([k, f]) => {
    const el = f();
    if (!el) return;
    const grip = heightGrip('Drag to change the height · double-click for automatic', {
      start: () => {
        const h0 = el.getBoundingClientRect().height;
        return dy => {
          settings.panelH = {
            ...settings.panelH,
            [k]: Math.round(Math.max(panelMin(k), Math.min(innerHeight - 140, h0 + dy))),
          };
          applyPanelH();
          const got = Math.round(el.getBoundingClientRect().height);
          const want = settings.panelH[k];
          if (want !== undefined && got < want) settings.panelH[k] = got;
        };
      },
      end: applySettings,
      reset: () => {
        const p = { ...settings.panelH };
        delete p[k];
        settings.panelH = p;
        applyPanelH();
        applySettings();
      },
    });
    grip.dataset.panel = k;
    el.insertAdjacentElement('afterend', grip);
  });

  addEventListener('resize', fitSides);
  // the columns change with the window and the open chat, and the widgets in them as they fill, fold or load
  const refit = new ResizeObserver(() => requestAnimationFrame(fitSides));
  for (const el of htmlIn(document, '.side, #tray, .box[data-box]')) refit.observe(el);

  applyPanelH();

  const myraNameIn = elementById('myraNameIn', HTMLInputElement);
  myraNameIn.oninput = () => {
    settings.myraName = myraNameIn.value.slice(0, 18);
    applySettings();
  };

  myraNameIn.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') myraNameIn.blur();
  };

  $('setTabs').onclick = e => {
    const b = closestTo(e.target, '[data-tab]');
    if (b) setTab(b.dataset.tab ?? 'general');
  };

  setTab('general');

  $('usLimits').onclick = () => Fenmyr.openURL('https://claude.ai/settings/usage');

  $('sendFeedback').onclick = () => Fenmyr.openURL('https://github.com/chiangs/fenmyr/issues/new');
  // ideas and bugs go to this version's GitHub issues
  $('usReset').onclick = async () => {
    await Fenmyr.resetUsage();
    void showUsage();
  };

  $('setClose').onclick = closeSettings;
}
