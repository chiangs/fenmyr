import { updateCommand } from '../../shared/buildStamp.ts';
import type { UpdateInfo } from '../../shared/ops.ts';
import { messageOf } from '../core/base.ts';
import { $, stage } from '../core/dom.ts';
import { saveNow } from '../core/history.ts';
import { askToLeave } from '../media/leaveRecording.ts';
import { OS } from '../platform/osWords.ts';
import { currentBuild, currentChannel, installedLine, loadBuild } from '../settings/about.ts';
import { setTab } from '../settings/colors.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { elementById, esc } from '../ui/dom.ts';
import { initChannelRow, paintChannel } from './channelRow.ts';

// ---------- updates: check GitHub for a newer Fenmyr (about once a day), show what's new, update with one tap ----------
let updInfo: UpdateInfo | { error: true } | null = null;
// the preview build asks about automatic updates every time it starts, until someone answers
let answered = false;
// while Update now runs, a check must not cover its progress or re-enable its button
let updating = false;
// What the last update said when it stopped after closing Fenmyr. It keeps the bar until it is closed or Update now is
// pressed, so a check for a new version doesn't write over it.
let told = '';
const button = (id: string) => elementById(id, HTMLButtonElement);
// A Mac and Windows rebuild the whole app, which takes minutes; Linux reinstalls in about half a minute.
const howLong = () => (OS === 'mac' || OS === 'windows' ? 'in a few minutes' : 'in about 30 seconds');
// The installer runs apart from this copy and closes it when the update works, so this only settles when it stopped
// early, and then what it said takes the place of "Updating…". Until then the step it is on shows, asked for every 2 s,
// so a wait of minutes is seen to move; `then` is what follows the step.
// The bar and Settings each have the button, and a second installer would build over the first.
function updateNow(show: (words: string) => void, then: string) {
  if (updating) return Promise.reject(new Error('Fenmyr is already updating.'));
  updating = true;
  return Fenmyr.updateNow(currentChannel())
    .then(
      () =>
        new Promise<never>((_, fail) => {
          const ask = setInterval(async () => {
            const p = await Fenmyr.updateProgress();
            if (p?.stopped) {
              clearInterval(ask);
              fail(new Error(p.stopped));
            } else if (p?.step) show(`${p.step} ${then}`);
          }, 2000);
        }),
    )
    .catch(e => {
      updating = false;
      throw e;
    });
}

// every kind of answer the host can give, read the same way
function readUpdate(u: typeof updInfo) {
  return {
    repo: !!u && 'repo' in u,
    release: !!u && 'release' in u,
    offline: !!u && 'offline' in u,
    channel: u && 'channel' in u ? u.channel : undefined,
    behind: u && 'behind' in u ? u.behind : 0,
    since: u && 'since' in u ? u.since : '',
    latest: u && 'latest' in u ? u.latest : '',
    notes: u && 'notes' in u ? u.notes : [],
    preview: !!u && 'preview' in u && !!u.preview,
  };
}

// someone answered in Settings instead of on the bar
export function autoUpdateAnswered(on: boolean) {
  answered = true;
  if (on && updInfo) showUpdate();
}

export async function checkUpdate(force = false) {
  if (!Fenmyr.native || updating) return;
  let last = 0;
  try {
    last = Number(localStorage.getItem('fenmyr:updChecked')) || 0;
    // ignores on purpose: storage can be blocked; with no last check on record, it checks now
  } catch (_e) {}
  if (!force && Date.now() - last < 15 * 60 * 1000 && updInfo) return showUpdate(); // at most every 15 minutes (it used to wait 20 hours, so an app left open never noticed)
  $('suSub').textContent = 'Checking for a new version…';
  await loadBuild();
  try {
    updInfo = await Fenmyr.updateCheck(currentChannel());
    localStorage.setItem('fenmyr:updChecked', String(Date.now()));
  } catch (_e) {
    updInfo = { error: true };
  }
  showUpdate();
}

function updateLine(u: ReturnType<typeof readUpdate>, have: string) {
  const n = u.behind;
  const stay = 'Your boards and settings stay just as they are.';
  if (!u.repo && !u.release)
    return `To get updates, run ${updateCommand(OS === 'windows')} once in a terminal from your Fenmyr folder. After that it works from here.`;
  if (u.offline) return 'I couldn’t reach GitHub just now. I’ll try again later.';
  if (n > 0 && u.latest)
    return `Version ${u.latest.replace(/^v/, '')} is ready${have ? ` (you have ${have})` : ''}. ${stay}`;
  if (n > 0) return `${n} update${n > 1 ? 's' : ''} since your version${have ? ` (${have})` : ''}. ${stay}`;
  // leaving Beta never downgrades: the install waits for a stable release that is newer than the beta
  const build = currentBuild();
  if (u.channel === 'stable' && build?.prerelease)
    return `You’re on ${build.version}. You’ll move to Stable with the next stable release.`;
  return `You’re up to date${have ? ` (${have})` : ''}.`;
}

function showUpdate() {
  if (updating) return;
  const u = readUpdate(updInfo),
    n = u.behind;
  if (u.since && !u.release) {
    const d = new Date(`${u.since}T12:00`);
    if (!Number.isNaN(d.getTime())) u.since = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  $('gearBtn').classList.toggle('has-update', n > 0);
  $('setUpdate').classList.toggle('ready', n > 0);
  $('suGo').hidden = !(n > 0);
  $('suTitle').textContent = n > 0 ? `A new Fenmyr is ready ✦` : 'Updates';
  $('suSub').textContent = updateLine(u, installedLine());
  paintChannel(!!u.channel);
  const notes = u.notes.slice(0, 8);
  $('suNotes').hidden = !(n > 0 && notes.length);
  $('suNotes').innerHTML = notes
    .map(t => {
      const line = esc(t);
      return `<li>${line}</li>`;
    })
    .join('');
  // a quiet bar on the board instead of a pop-up: shown once there's a new version, hidden with × until the next one
  const ver = String(u.latest || u.since || '')
      .replace(/^v/, '')
      .replace(/\.0$/, ''),
    key = `${u.latest || ''}:${u.since || ''}:${n}`;
  $('upBar').dataset.key = key;
  if (told) return;
  $('upBar').classList.remove('told');
  let hid = '';
  try {
    hid = localStorage.getItem('fenmyr:upbarHidden') || '';
    // ignores on purpose: storage can be blocked; the bar then shows even where it was hidden
  } catch (_e) {}
  $('ubText').textContent = u.latest ? `Fenmyr ${ver} is ready` : 'A new Fenmyr is ready';
  button('ubGo').disabled = false;
  $('ubGo').textContent = 'Update now';
  $('upBar').classList.remove('busy');
  // only an AppImage puts an update in when Fenmyr quits; an install from the code updates through Update now alone,
  // so it isn't asked, promised or prepared, and has no switch for it
  const onQuit = u.release;
  $('setAuto').hidden = !onQuit;
  // the first time there's an update, the bar asks once if Fenmyr may keep things up to date; the answer becomes a switch in Settings
  const asking = onQuit && n > 0 && (settings.autoUpdate === undefined || (u.preview && !answered)); // the preview always asks, so it can be shown again
  $('upBar').classList.toggle('ask', asking);
  requestAnimationFrame(fitUpBar);
  $('ubYes').hidden = $('ubNo').hidden = !asking;
  $('ubNotes').hidden = $('ubGo').hidden = asking;
  if (asking) $('ubText').textContent = `Fenmyr ${ver} is ready. Keep it up to date for you?`;
  else if (onQuit && n > 0 && settings.autoUpdate)
    $('ubText').textContent = `Fenmyr ${ver} is ready. I’ll put it in when you quit, or`;
  if (onQuit && n > 0 && settings.autoUpdate && !asking) prepareUpdate();
  $('upBar').hidden = !(n > 0) || (!asking && hid === key && !u.preview);
  fitUpBar();
}

function tellEnded(words: string) {
  told = words;
  $('ubText').textContent = words;
  $('ubYes').hidden = $('ubNo').hidden = $('ubNotes').hidden = true;
  $('ubGo').hidden = false;
  $('upBar').classList.remove('ask');
  $('upBar').classList.add('told');
  $('upBar').hidden = false;
  fitUpBar();
}

// the most the sentences of a stopped update take across, the least they are read well in beside the board's name, and
// the least they have beside their own buttons, which go under them in a small window with a panel on each side
const TOLD_WIDTH = 620,
  TOLD_ROOM = 420,
  TOLD_BESIDE = 340;
// the bar sits at the top centre; if it would touch the board's name, it slides down just below it
function fitUpBar() {
  const b = $('upBar');
  if (b.hidden) return;
  b.classList.remove('low');
  b.classList.remove('tall');
  b.style.left = b.style.top = b.style.maxWidth = '';
  // centre it in the open space between the board's name and the tools and panels on the right; only if that's too tight does it step down
  const st = stage.getBoundingClientRect(),
    t = document.querySelector('.top')?.getBoundingClientRect(),
    w = b.getBoundingClientRect().width;
  const right = [...$('sideR').children, $('tools')]
    .map(el => el.getBoundingClientRect())
    .filter(r => r.width && r.top < 140)
    .reduce((m, r) => Math.min(m, r.left), st.right);
  const from = (t ? t.right : st.left) + 20,
    to = right - 20;
  if (b.classList.contains('told') && !document.body.classList.contains('phone')) {
    // sentences wrap, so it takes the room there is, and steps down below the name where that would make a column of them
    const low = to - from < TOLD_ROOM,
      start = low && t ? t.left : from,
      room = to - start;
    b.classList.toggle('low', low);
    b.classList.toggle('tall', room < TOLD_BESIDE);
    // a long name takes a second line in a small window
    if (low && t) b.style.top = `${t.bottom - st.top + 12}px`;
    b.style.maxWidth = `${Math.min(TOLD_WIDTH, room)}px`;
    b.style.left = `${(start + to) / 2 - st.left}px`;
  } else if (to - from >= w) b.style.left = `${(from + to) / 2 - st.left}px`;
  else if (t) {
    const r = b.getBoundingClientRect();
    if (r.left < t.right + 16 && r.right > t.left - 16) b.classList.add('low');
  }
}
// the board mustn't grab presses on the bar
// automatic updates: get the new version ready quietly; it goes in when Fenmyr quits
let preparing: Promise<unknown> | null = null;

function prepareUpdate() {
  if (preparing) return;
  preparing = Fenmyr.updatePrepare().catch(() => {
    preparing = null;
  });
}
export function initUpdates() {
  if (!Fenmyr.native) $('setUpdate').style.display = 'none';

  $('suCheck').onclick = () => checkUpdate(true);
  initChannelRow(() => void checkUpdate(true));

  void Fenmyr.updateEnded().then(words => {
    if (words && !updating) tellEnded(words);
  });

  setInterval(() => checkUpdate(), 60 * 60 * 1000);
  // still open: look again every hour
  addEventListener('focus', () => checkUpdate());
  // and whenever you come back to the window (no more than every 15 minutes)
  ['pointerdown', 'mousedown', 'dblclick'].forEach(t => {
    $('upBar').addEventListener(t, e => e.stopPropagation());
  });

  addEventListener('resize', () => fitUpBar());
  // a board that opens with a longer name, or a panel that folds, moves the room it has
  const beside = new ResizeObserver(() => fitUpBar());
  for (const el of [document.querySelector('.top'), $('sideR'), $('tools')]) if (el) beside.observe(el);

  $('ubYes').onclick = () => {
    answered = true;
    settings.autoUpdate = true;
    applySettings();
    showUpdate();
    prepareUpdate();
    $('ubText').textContent = 'Lovely ✦ I’ll update when you quit Fenmyr, or';
    fitUpBar();
  };

  $('ubNo').onclick = () => {
    answered = true;
    settings.autoUpdate = false;
    applySettings();
    showUpdate();
  };

  $('ubX').onclick = () => {
    told = '';
    const { key } = $('upBar').dataset;
    try {
      // none until the first check has answered, when the bar can only be telling how the last update ended
      if (key) localStorage.setItem('fenmyr:upbarHidden', key);
      // ignores on purpose: storage can be blocked or full; the bar comes back on the next start
    } catch (_e) {}
    $('upBar').hidden = true;
  };

  $('ubNotes').onclick = () => {
    $('gearBtn').click();
    setTab('about');
    setTimeout(() => $('setUpdate').scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
  };

  $('ubGo').onclick = async () => {
    if (!(await askToLeave({ type: 'update' }))) return;
    await saveNow();
    told = '';
    $('upBar').classList.remove('told');
    button('ubGo').disabled = true;
    $('ubGo').textContent = 'Updating…';
    $('upBar').classList.add('busy');
    const then = `Fenmyr will reopen ${howLong()}.`;
    $('ubText').textContent = `Getting the new version. ${then}`;
    fitUpBar();
    try {
      await updateNow(words => {
        $('ubText').textContent = words;
        fitUpBar();
      }, then);
    } catch (e) {
      $('ubText').textContent = messageOf(e);
      $('upBar').classList.add('told');
      $('ubGo').textContent = 'Update now';
      button('ubGo').disabled = false;
      $('upBar').classList.remove('busy');
      fitUpBar();
    }
  };

  $('suGo').onclick = async () => {
    if (!(await askToLeave({ type: 'update' }))) return;
    await saveNow();
    if (told) $('upBar').hidden = true;
    told = '';
    button('suGo').disabled = true;
    $('suGo').textContent = 'Updating…';
    const then = `Fenmyr will close and reopen ${howLong()}.`;
    $('suSub').textContent = `Getting the new version and rebuilding. ${then}`;
    try {
      await updateNow(words => {
        $('suSub').textContent = words;
      }, then);
    } catch (e) {
      button('suGo').disabled = false;
      $('suGo').textContent = 'Update now';
      $('suSub').textContent = messageOf(e);
    }
  };

  for (const b of document.querySelectorAll('[data-url]'))
    if (b instanceof HTMLElement) b.onclick = () => Fenmyr.openURL(b.dataset.url ?? '');
}
