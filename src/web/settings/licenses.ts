import { isRecord } from '../../shared/model.ts';
import type { CaelestiaScheme } from '../../shared/ops.ts';
import { assistiveChanged } from '../app/assistive.ts';
import { autoUpdateAnswered } from '../app/updates.ts';
import { COLOR_NAMES, messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { appState, session } from '../core/state.ts';
import { openSettingsKey } from '../input/shortcuts.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { closeOnceFlushed } from '../media/closeRecording.ts';
import { clearDrafts } from '../myra/chatDraft.ts';
import { renderChat, sessionChats } from '../myra/chatLog.ts';
import { hopMyra } from '../myra/goos.ts';
import { bringPlansBack, dropPlan } from '../myra/heldPlan.ts';
import { showConnections } from '../myra/helpers.ts';
import { chirp, say } from '../myra/say.ts';
import { localModelEvent } from '../myra/status.ts';
import { dropVibe } from '../myra/vibeHeld.ts';
import { buildEvent } from '../proto/build.ts';
import { dropWaiting } from '../proto/buildSlot.ts';
import { renderDockHead } from '../proto/dockHead.ts';
import { ghLoginEnded } from '../repo/setup.ts';
import { closestTo, esc, htmlIn } from '../ui/dom.ts';
import { closeSettings } from './colors.ts';
import { flagOn, setChoice, setFlag, settings } from './settings.ts';
import { applySettings } from './widgets.ts';

type Licence = {
  name: string;
  version: string;
  license: string;
  where: string;
  url: string;
  note: string;
  text: string;
};
const text = (v: unknown) => (typeof v === 'string' ? v : '');

// web/licenses.js is a script that sets a global, so what it holds is checked like any other outside data
function readLicences() {
  const raw: unknown = Reflect.get(window, 'FENMYR_LICENSES');
  if (!isRecord(raw)) return null;
  const items: Licence[] = (Array.isArray(raw.items) ? raw.items : []).filter(isRecord).map(i => ({
    name: text(i.name),
    version: text(i.version),
    license: text(i.license),
    where: text(i.where),
    url: text(i.url),
    note: text(i.note),
    text: text(i.text),
  }));
  return { fenmyr: text(raw.fenmyr), fenmyrLicense: text(raw.fenmyrLicense), items };
}

// the host's theme, as it arrives from the bridge
function readScheme(d: unknown): CaelestiaScheme | null {
  if (!isRecord(d) || typeof d.name !== 'string' || (d.mode !== 'dark' && d.mode !== 'light') || !isRecord(d.colours))
    return null;
  const colours: Record<string, string> = {};
  for (const [k, v] of Object.entries(d.colours)) if (typeof v === 'string') colours[k] = v;
  return { name: d.name, mode: d.mode, colours };
}

// ---------- About → Licenses: Myra's license and every third-party notice (web/licenses.js, made by tools/notices.js) ----------
let licLoading: Promise<unknown> | null = null;

const loadLicenses = () =>
  licLoading ||
  (licLoading = new Promise((res, rej) => {
    if (Reflect.get(window, 'FENMYR_LICENSES')) return res(true);
    const sc = document.createElement('script');
    sc.src = 'licenses.js';
    sc.onload = res;
    sc.onerror = rej;
    document.head.appendChild(sc);
  }));

async function openLicenses() {
  $('licView').classList.add('on');
  try {
    await loadLicenses();
  } catch (_e) {
    $('licBody').innerHTML = '<p class="lic-loading">The licence list is missing from this copy.</p>';
    return;
  }
  if ($('licBody').dataset.done) return;
  const L = readLicences();
  if (!L) return;
  const row = (i: Licence) => {
    const name = esc(i.name),
      ver = esc(i.version),
      version = i.version ? ` <span>${ver}</span>` : '',
      license = esc(i.license),
      where = esc(i.where),
      url = esc(i.url),
      shownUrl = esc((i.url ?? '').replace(/^https?:\/\//, '')),
      link = i.url ? ` · <button class="set-link" data-url="${url}">${shownUrl}</button>` : '',
      noteText = esc(i.note),
      note = i.note ? `<p class="lic-note">${noteText}</p>` : '',
      chromium =
        i.name === 'Electron' && Fenmyr.native
          ? '<p><button class="set-btn" id="licChromium">Open Chromium’s licences</button></p>'
          : '',
      text = esc(i.text);
    return `<details class="lic-item"><summary><b>${name}</b>${version}<em>${license}</em></summary>
      <p class="lic-meta">${where}${link}</p>${note}
      ${chromium}<pre>${text}</pre></details>`;
  };
  const count = L.items.length,
    own = esc(L.fenmyr),
    ownLicence = esc(L.fenmyrLicense),
    rows = L.items.map(row).join('');
  $('licBody').innerHTML =
    `<p class="lic-intro">Fenmyr is open source under the ${ownLicence}. The name Fenmyr, its logo, Myra the cloudberry and her art are reserved by Stephen Chiang. It includes ${count} pieces of software made by others, each listed with its licence.</p>
      <details class="lic-item lic-fenmyr" open><summary><b>Fenmyr</b><em>${ownLicence}</em></summary><pre>${own}</pre></details>` +
    rows;
  $('licBody').dataset.done = '1';
  for (const b of htmlIn($('licBody'), '[data-url]')) b.onclick = () => Fenmyr.openURL(b.dataset.url ?? '');
  const chromium = document.getElementById('licChromium');
  if (chromium) chromium.onclick = () => Fenmyr.chromiumLicenses().catch(e => say(messageOf(e), 5000));
}

const closeLicenses = () => $('licView').classList.remove('on');

// Switching chats off (or to "until I quit") removes what's saved in the board files right away, unsent drafts included.
// Those drafts stay in memory until the app quits, and switching back writes nothing until the next edit. Prototype
// boards always keep their chat and draft, so that switch leaves them alone. Clear all chats clears them too.
async function clearSavedChats(keepPrototypes: boolean) {
  const list = await Fenmyr.list();
  const has = (log: unknown) => Array.isArray(log) && log.length > 0;
  // each board as it is when its turn comes, open or not, so a board opened meanwhile is not written from an older copy
  for (const b of list)
    await changeBoard(b.id, bb => {
      if ((keepPrototypes && bb.kind === 'prototype') || !(has(bb.chat) || has(bb.chats) || bb.chatDraft)) return false;
      bb.chat = [];
      delete bb.chats;
      delete bb.chatDraft;
      return true;
    });
}

export const newNoteColor = () =>
  settings.noteColor === 'random' ? COLOR_NAMES[1 + Math.floor(Math.random() * 6)] : settings.noteColor;

export const snapTo = (v: number) => (settings.snap ? Math.round(v / settings.gridSize) * settings.gridSize : v);

export function initLicences() {
  $('openLicenses').onclick = openLicenses;
  $('licClose').onclick = closeLicenses;

  $('licView').onclick = e => {
    if (e.target === $('licView')) closeLicenses();
  };

  addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && $('licView').classList.contains('on')) {
        e.stopImmediatePropagation();
        closeLicenses();
      }
    },
    true,
  );

  $('settings').onclick = e => {
    if (e.target === $('settings')) closeSettings();
  };

  $('wgReset').onclick = () => {
    settings.layout = null;
    applySettings();
    chirp('Widgets are back where they started ✦', 2600);
  };

  $('obMyra').onclick = $('myraColors').onclick = e => {
    const b = closestTo(e.target, '[data-mc]');
    if (b) {
      settings.myra = b.dataset.mc ?? 'golden';
      applySettings();
      hopMyra();
    }
  };

  for (const t of document.querySelectorAll('[data-set]')) {
    if (!(t instanceof HTMLInputElement)) continue;
    t.onchange = () => {
      // read now, not at start-up: the tilt switch stands for another setting in a theme that sits cards straight
      const key = t.dataset.set ?? '';
      setFlag(key, t.checked);
      applySettings();
      if (key === 'autoUpdate') autoUpdateAnswered(!!flagOn(key));
    };
  }

  $('skipBack').onclick = bringPlansBack;

  $('recheck').onclick = () => showConnections(true);

  $('clearChats').onclick = async () => {
    clearDrafts();
    dropPlan();
    dropVibe();
    // the requests waiting their turn go with the blocks that showed them and their Cancel
    dropWaiting();
    await clearSavedChats(false);
    Object.keys(sessionChats).forEach(k => {
      delete sessionChats[k];
    });
    renderChat();
    // the builds' records went with the chats, so a prototype's changes counter has nothing left to count
    if (session.board) renderDockHead(session.board);
    $('clearChats').textContent = 'Cleared ✓';
    setTimeout(() => ($('clearChats').textContent = 'Clear all chats'), 1800);
  };

  for (const g of htmlIn(document, '[data-seg]')) {
    const key = g.dataset.seg ?? '';
    g.onclick = e => {
      const v = closestTo(e.target, '[data-v]')?.dataset.v;
      if (v === undefined) return;
      setChoice(key, v);
      applySettings();
      if (key === 'chatKeep' && v !== 'board') void clearSavedChats(true);
      if (key === 'chatKeep') renderChat();
    };
  }

  $('noteColors').onclick = e => {
    const b = closestTo(e.target, '[data-nc]');
    if (b) {
      settings.noteColor = b.dataset.nc ?? 'random';
      applySettings();
    }
  };

  matchMedia('(prefers-color-scheme: dark)').addEventListener(
    'change',
    () => settings.theme === 'system' && applySettings(),
  );

  window.__fenmyrEvent = (name, data) => {
    if (name === 'caelestia') {
      appState.cae = readScheme(data);
      applySettings();
    } else if (name === 'boardsChanged') {
      window.__boardsChanged?.();
      window.__outsideEdits?.(data);
    } else if (name === 'assistiveTech') assistiveChanged(data);
    else if (name === 'settings') openSettingsKey();
    else if (name === 'flushBeforeClose') void closeOnceFlushed();
    else if (name === 'ghLogin') ghLoginEnded(data);
    else if (name === 'protoBuild') buildEvent(data);
    else if (name === 'localModel') localModelEvent(data);
  };
  // a new wallpaper or scheme: restyle right away
  Fenmyr.caelestia()
    .then(d => {
      appState.cae = d;
      if (d) applySettings();
    })
    // ignores on purpose: the colours of Caelestia are a nicety, and the host logs a call that fails
    .catch(() => {});

  appState.deselectAt = 0;

  $('revealBoards').onclick = () => Fenmyr.reveal();
}
