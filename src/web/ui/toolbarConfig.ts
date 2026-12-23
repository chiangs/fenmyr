import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { boardMenu } from '../features/export.ts';
import { renderSees } from '../myra/seesStrip.ts';
import { paintStatus } from '../myra/status.ts';
import { setTab } from '../settings/colors.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { activeGrants, vaults } from '../vault/vaults.ts';
import { closestTo, esc, htmlIn } from './dom.ts';
import { closeMenuOf, openLeftOfPanel } from './popover.ts';
import { onFold } from './sideFold.ts';
import { PANEL, TOOLBAR } from './toolbarTable.ts';

// the HTML elements matching a selector, under root
const toolButton = (k: string) => {
  const b = $('tools').querySelector(`:scope > [data-add="${k}"]`);
  return b instanceof HTMLElement ? b : null;
};
const iconOf = (b: Element) => b.querySelector('svg')?.outerHTML || '';

const nameOf = (b: HTMLElement) => TOOLBAR.tool(b.dataset.add ?? '')?.label ?? '';

// Why the Vault note tool can't be used on this board, or null when it can. It stays in the panel either way, so a
// person who has never connected a vault sees that it exists, and learns from its tooltip what it is waiting for.
const vaultInactive = () => {
  try {
    if (!Fenmyr.native || vaults.length === 0) return 'no vault connected';
    return activeGrants(session.board).length === 0 ? 'this board has no vault access' : null;
  } catch (_e) {
    // no board has loaded yet
    return 'no vault connected';
  }
};

const inactiveWhy = (id: string) => (TOOLBAR.tool(id)?.needs === 'vault' ? vaultInactive() : null);

// what a tool's tooltip says while it can be used: its name, and its key when it has one
const tipOf = (t: { label: string; key?: string }) => (t.key ? `${t.label} · ${t.key}` : t.label);

// A tool that waits on something is inactive, not hidden: a click and its key do nothing, its tooltip says why, and
// it is back to what renderTools made it the moment the wait is over.
function paintInactive(b: HTMLElement, id: string) {
  const t = TOOLBAR.tool(id);
  if (!t) return;
  const why = inactiveWhy(id);
  if (why === null) {
    b.removeAttribute('aria-disabled');
    b.dataset.tip = tipOf(t);
    b.setAttribute('aria-label', t.aria ?? tipOf(t));
    return;
  }
  const said = `${t.label}: ${why}`;
  b.setAttribute('aria-disabled', 'true');
  b.dataset.tip = said;
  b.setAttribute('aria-label', said);
  b.classList.remove('on');
}

export function renderTools() {
  const more = $('tbMore');
  for (const t of TOOLBAR.tools) {
    const tip = tipOf(t),
      b = document.createElement('button'),
      icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    b.dataset.add = t.id;
    b.setAttribute('aria-label', t.aria ?? tip);
    b.dataset.tip = tip;
    if (t.lit) b.className = 'on';
    if (t.toggle) b.ariaPressed = 'false';
    if (t.opens) {
      b.setAttribute('aria-haspopup', t.opens);
      b.ariaExpanded = 'false';
    }
    icon.setAttribute('class', 'ic');
    icon.dataset.ico = t.icon;
    icon.dataset.icoFill = '';
    icon.setAttribute('width', '18');
    icon.setAttribute('height', '18');
    b.append(icon);
    more.before(b);
  }
  hydrateIcons($('tools'));
}

export function applyToolbar() {
  const box = $('tools'),
    hidden = new Set(settings.toolbar?.hidden ?? []);
  const order = TOOLBAR.order(settings.toolbar?.order ?? [], settings.toolbar?.chosen === true);
  const end = $('tbMore'),
    want = order.map(toolButton).filter(b => b !== null),
    now = htmlIn(box, ':scope > [data-add]');
  // This runs after every settings change, so after a side folds too (ui/sideFold.ts). A tool put back where it is, or ··· hidden
  // for a new fit, would start its motion over, so each is done only for a change.
  const moved = want.some((b, i) => b !== now[i]),
    size = settings.tbSize || 'm',
    changed =
      moved || document.body.dataset.tb !== size || want.some(b => b.hidden !== hidden.has(b.dataset.add ?? ''));
  if (moved) for (const b of want) box.insertBefore(b, end);
  order.forEach(k => {
    const b = toolButton(k);
    if (b) {
      b.hidden = hidden.has(k);
      if (TOOLBAR.tool(k)?.needs === 'vault') paintInactive(b, k);
    }
  });
  document.body.dataset.tb = size;
  if (changed) fitPanel();
  try {
    renderSees();
    paintStatus();
    // ignores on purpose: the chat's strip and status line are drawn after the toolbar is laid out, and a throw in
    // them must not stop it being returned
  } catch (_e) {}
  return order;
}

// Settings → Layout → Toolbar: the tool list (switches + drag to reorder) and the icon size
export function renderTbList() {
  const L = $('setTbList');
  if (!L) return;
  const order = applyToolbar(),
    hidden = new Set(settings.toolbar?.hidden ?? []);
  L.innerHTML = order
    .map(k => {
      const b = toolButton(k);
      if (!b) return '';
      const key = esc(TOOLBAR.tool(k)?.key ?? ''),
        off = hidden.has(k) ? ' off' : '',
        icon = iconOf(b),
        name = esc(nameOf(b)),
        keycap = key ? `<kbd class="keycap">${key}</kbd>` : '',
        checked = hidden.has(k) ? '' : 'checked';
      // a hidden tool's key stays as it is: its shortcut still works
      return `<div class="tbe-row${off}" draggable="true" data-tb="${k}"><span class="tbe-grip">⋮⋮</span><span class="tbe-ic">${icon}</span><span class="tbe-name">${name}</span><span class="tbe-key">${keycap}</span><input type="checkbox" class="tgl" ${checked} aria-label="Show ${name}"></div>`;
    })
    .join('');
  markGroups(L);
}

// a heading over each run of one group's tools, where the panel starts a row under a hairline, so a drag shows when a
// tool leaves its group and splits the one it lands in
function markGroups(L: HTMLElement) {
  for (const h of htmlIn(L, '.tbe-group')) h.remove();
  const rows = htmlIn(L, '.tbe-row'),
    starts = new Set(TOOLBAR.starts(rows.map(r => r.dataset.tb ?? '')));
  rows.forEach((r, i) => {
    const k = r.dataset.tb ?? '';
    if (i > 0 && !starts.has(k)) return;
    const group = TOOLBAR.tool(k)?.group ?? '',
      h = document.createElement('div');
    h.className = 'tbe-group';
    h.textContent = group.charAt(0).toUpperCase() + group.slice(1);
    r.before(h);
  });
}

const openToolbarSettings = () => {
  $('gearBtn').click();
  setTab('layout');
};

const idsOf = (bs: readonly HTMLElement[]) => bs.map(b => b.dataset.add ?? '');

// A tool in the last column is marked .tb-end, and its tooltip ends level with its right edge, which keeps it in the window.
function endsAt(b: HTMLElement, last: boolean) {
  b.classList.toggle('tb-end', last);
  if (last) b.dataset.tipAt = 'below-end';
  else b.removeAttribute('data-tip-at');
}

// Each group starts a row under a hairline (.tb-start).
function markRows(shown: readonly HTMLElement[], cols: number) {
  const starts = new Set(TOOLBAR.starts(idsOf(shown))),
    more = $('tbMore');
  let col = 0;
  for (const b of shown) {
    const start = starts.has(b.dataset.add ?? '');
    if (start) col = 0;
    b.classList.toggle('tb-start', start);
    endsAt(b, col === cols - 1);
    col = (col + 1) % cols;
  }
  endsAt(more, !more.hidden && col === cols - 1);
}

// the most of the window's height the panel takes before tools tuck
const MAX_SHARE = 0.45;

/** Tucks tools into ··· in the table's tuck order while the panel is more than PANEL.maxRows rows or MAX_SHARE of the
 *  window tall. Rows come from the groups and the columns, so a tool never tucks for width. One tool always stays.
 *  It runs a frame after the panel resizes, so a caller that measures the panel straight after changing its room runs
 *  it first. */
export function fitPanel() {
  const box = $('tools'),
    more = $('tbMore');
  for (const b of htmlIn(box, ':scope > .tb-over')) b.classList.remove('tb-over');
  more.hidden = true;
  let shown = htmlIn(box, ':scope > [data-add]').filter(b => !b.hidden);
  // in a phone's sheet, or hidden, every tool shows; the panel fits again when it is back
  const laidOut = !document.body.classList.contains('phone') && box.checkVisibility(),
    cols = laidOut ? getComputedStyle(box).gridTemplateColumns.split(' ').length : 1,
    queue = laidOut ? TOOLBAR.tuckOrder(idsOf(shown)).slice(0, -1) : [];
  markRows(shown, cols);
  for (const id of queue) {
    if (TOOLBAR.rows(idsOf(shown), cols, !more.hidden) <= PANEL.maxRows && box.offsetHeight <= innerHeight * MAX_SHARE)
      break;
    shown.find(b => b.dataset.add === id)?.classList.add('tb-over');
    shown = shown.filter(b => b.dataset.add !== id);
    more.hidden = false;
    markRows(shown, cols);
  }
}

/** Runs every frame, so it writes only on a change: ··· lights, and reads as pressed, while a tool tucked in it is in
 *  hand, and says it is expanded while its own menu shows or a picker opened from a tucked tool does, as that tool
 *  stands in for it. A class and an attribute set from here, not a :has() rule, which made every style recalc dearer. */
export function syncMore() {
  const more = $('tbMore'),
    tucked = $('tools'),
    held = !!tucked.querySelector(':scope > .tb-over.on'),
    open =
      !!tucked.querySelector(':scope > .tb-over[aria-expanded="true"]') || !!document.querySelector('#rowMenu.tb-menu');
  // putting a tool down clears every lit button in the bar, ··· too, so each is checked on its own
  if (more.classList.contains('on') !== held) more.classList.toggle('on', held);
  if ((more.ariaPressed === 'true') !== held) more.ariaPressed = held ? 'true' : null;
  if ((more.ariaExpanded === 'true') !== open) more.ariaExpanded = String(open);
}

export function initToolbarSettings() {
  // ---------- your toolbar: pick which tools show at the bottom and in what order (shortcuts keep working for hidden ones) ----------
  (() => {
    const L = $('setTbList');
    if (!L) return;
    const now = () => ({
      order: TOOLBAR.saved(htmlIn(L, '.tbe-row').map(r => r.dataset.tb ?? '')),
      hidden: htmlIn(L, '.tbe-row')
        .filter(r => !r.querySelector('input')?.checked)
        .map(r => r.dataset.tb ?? ''),
    });
    const commit = () => {
      settings.toolbar = { ...now(), chosen: true };
      applySettings();
    };
    L.onchange = e => {
      if (e.target instanceof HTMLInputElement) {
        e.target.closest('.tbe-row')?.classList.toggle('off', !e.target.checked);
        commit();
      }
    };
    let dragging: HTMLElement | null = null;
    L.ondragstart = e => {
      dragging = closestTo(e.target, '.tbe-row', HTMLElement);
      if (!dragging) return;
      dragging.classList.add('drag');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragging.dataset.tb ?? '');
      }
    };
    L.ondragover = e => {
      if (!dragging) return;
      e.preventDefault();
      const r = closestTo(e.target, '.tbe-row', HTMLElement);
      if (!r || r === dragging) return;
      const box = r.getBoundingClientRect(),
        before = e.clientY < box.top + box.height / 2 ? r : r.nextElementSibling;
      if (before === dragging || (before === null && L.lastElementChild === dragging)) return;
      L.insertBefore(dragging, before);
      markGroups(L);
    };
    L.ondragend = () => {
      if (!dragging) return;
      dragging.classList.remove('drag');
      dragging = null;
      commit();
    };
    $('tbReset').onclick = () => {
      delete settings.toolbar;
      settings.tbSize = 'm';
      applySettings();
      renderTbList();
    };
  })();

  $('tools').addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    boardMenu(e, [{ label: 'Customise toolbar…', run: openToolbarSettings }]);
    openLeftOfPanel($('rowMenu'), closestTo(e.target, 'button') ?? $('tools'));
  });
  // pickers that open from a tool open from ··· when the tool is tucked away
  $('tbMore').onclick = e => {
    e.stopPropagation();
    // a second press on ··· shuts its menu
    if (closeMenuOf($('tbMore'))) return;
    const over = htmlIn($('tools'), ':scope > .tb-over');
    boardMenu(
      { clientX: 0, clientY: 0 },
      [
        ...over.map(b => {
          const icon = iconOf(b),
            name = esc(nameOf(b)),
            inactive = b.getAttribute('aria-disabled') === 'true',
            why = esc(inactiveWhy(b.dataset.add ?? '') ?? ''),
            reason = inactive ? `<small>${why}</small>` : '';
          return {
            label: `<span class="tbm-row">${icon}<span>${name}${reason}</span></span>`,
            run: () => b.click(),
            // a tool whose picker is open from here stays ticked
            checked: b.classList.contains('on') || b.getAttribute('aria-expanded') === 'true',
            disabled: inactive,
          };
        }),
        '-',
        { label: 'Customise toolbar…', run: openToolbarSettings },
      ],
      $('tbMore'),
    );
    $('rowMenu').classList.add('tb-menu');
    openLeftOfPanel($('rowMenu'), $('tbMore'));
  };

  const fitSoon = () => requestAnimationFrame(fitPanel);
  addEventListener('resize', fitSoon);
  // The right widgets start under the panel, however many rows it has; it fits again once it shows after Home. The height is
  // written on their column, the one thing that reads it: on <body> it restyles every card on the board.
  const tellSide = (h: number) => {
    if (h) $('sideR').style.setProperty('--tools-h', `${h}px`);
  };
  // the height a fold has just fitted the panel to, which the observer then reports
  let foldedTo = 0;
  new ResizeObserver(([e]) => {
    const h = e?.borderBoxSize[0]?.blockSize ?? 0,
      fitted = foldedTo > 0 && Math.abs(h - foldedTo) < 0.5;
    foldedTo = 0;
    tellSide(h);
    if (!fitted) fitSoon();
  }).observe($('tools'));
  // a fold measures where things end, so the panel is fitted before it does
  onFold(() => {
    fitPanel();
    foldedTo = $('tools').getBoundingClientRect().height;
    tellSide(foldedTo);
  });
}
