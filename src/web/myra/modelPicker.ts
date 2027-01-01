// The pill under Myra's input and the menu it opens: the model and effort her calls run on. The choice is
// settings.myraModel, which src/web/hostCall.ts adds to every call listed in src/shared/localJobs.ts.
import { LOCAL_FIGURES } from '../../shared/localFigures.ts';
import { noteFor } from '../../shared/localJobs.ts';
import {
  DEFAULT_PROVIDER,
  EFFORTS,
  type Effort,
  listing,
  type ModelEntry,
  makeChoice,
  type ProviderId,
  type ProviderModels,
  versionName,
} from '../../shared/models.ts';
import { $ } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { checkBeforeClaude, refreshAfterClaude } from '../hostCall.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { closestTo, esc } from '../ui/dom.ts';
import { menuKeys } from '../ui/menuKeys.ts';
import { closeOnOutsidePress, openAbove, openFlyout } from '../ui/popover.ts';
import { type Fly, keyHtml, localHtml, openerRow, radioRow } from './modelRows.ts';
import { localFor } from './runOn.ts';
import { reply } from './say.ts';
import { renderSees } from './seesStrip.ts';
import { lookForLocal } from './status.ts';

const LEVELS: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max' };
const DEFAULT = 'Default';
const NONE_NAMED = 'Pick a model';
const FOLLOWS = 'Default follows your Claude Code settings.';
const NEWEST = 'Each model is the newest version Claude Code has.';
const HERE = 'Runs on this computer.';
const NO_LEVELS = 'Local models have no effort levels.';
// the menu opens without the local server's answer when that takes longer, on the models it last had
const LOCAL_WAIT = 300;

type Listed = { provider: ProviderId; entry: ModelEntry; away?: true };

// the host's last answer, asked for again each time the menu opens
let lists: ProviderModels[] = [];
// what a question reads the chosen model's context window from, so the board it sends fits
export const modelLists = () => lists;
const listed = (): Listed[] => lists.flatMap(p => p.models.map(entry => ({ provider: p.provider, entry })));
const isClaudes = (l: Listed) => l.provider === DEFAULT_PROVIDER;
const isChosen = ({ provider, entry }: Listed) =>
  settings.myraModel?.provider === provider && settings.myraModel.id === entry.id;
const hasModel = () => settings.myraModel?.id !== undefined;
const chosen = () => listed().find(isChosen);

// What the open menu was drawn from. An answer that comes while it is open changes the lists and not this, so a row picks
// the model it names. A local model that is chosen but not listed, as when its server is off, has its row here too.
let shown: Listed[] = [];
const claudes = () => shown.filter(isClaudes);
const locals = () => shown.filter(l => !isClaudes(l));
function takeShown() {
  const all = listed(),
    local = localFor(),
    lost = local?.id && !all.some(isChosen);
  shown = lost
    ? [...all, { provider: local.provider, entry: { id: local.id, name: local.id, efforts: [] }, away: true }]
    : all;
}

const pill = () => $('mcModel');
const menuEl = () => document.getElementById('mcModelMenu');
const flyEl = () => menuEl()?.querySelector<HTMLElement>('.mc-modelfly') ?? null;
// With a local model chosen the keyboard never starts on one of Claude's, where a second Enter would move Myra there
const checkedIn = (el: HTMLElement) =>
  el.querySelector<HTMLElement>('[aria-checked="true"], [data-picked]') ??
  (localFor() ? el.querySelector<HTMLElement>('[data-fly]') : null) ??
  el.querySelector<HTMLElement>('[role^="menuitem"]');

function showPill() {
  const choice = settings.myraModel,
    // a model the host no longer lists keeps its id as its name until the list says otherwise
    name = choice?.id === undefined ? undefined : (chosen()?.entry.name ?? (choice.id || NONE_NAMED)),
    level = choice?.effort ? LEVELS[choice.effort] : undefined,
    text = [name ?? DEFAULT, level].filter(Boolean).join(' ');
  $('mcModelText').textContent = text;
  pill().ariaLabel = text;
  const ran = chosen()?.entry.ran,
    answered = ran === undefined ? [] : [`Last answered as ${versionName(ran) ?? ran}`],
    follows = name === undefined || level === undefined ? [FOLLOWS] : [],
    local = localFor(),
    // a damaged local choice names no model, so there is nothing to say of where it runs
    where = local ? (local.id ? [HERE] : []) : follows;
  pill().dataset.tip = [text, ...answered, ...where].join('\n');
}

function menuHtml() {
  const models = claudes()
      .map((l, i) => radioRow(`data-model="${i}"`, isChosen(l), esc(l.entry.name), keyHtml(i < 9 ? String(i + 1) : '')))
      .join(''),
    off = radioRow('data-model="default"', !hasModel(), DEFAULT, keyHtml('0')),
    here = locals(),
    picked = here.find(isChosen),
    more = here.length ? openerRow('local', 'More models', picked?.entry.name ?? '', { picked: !!picked }) : '',
    level = settings.myraModel?.effort ? LEVELS[settings.myraModel.effort] : DEFAULT,
    effort = localFor() ? openerRow('effort', 'Effort', '', { off: NO_LEVELS }) : openerRow('effort', 'Effort', level),
    newest = models ? `<p id="mcModelNewest">${NEWEST}</p>` : '';
  return `${off}${models}${more}<span class="rm-sep" role="separator"></span>${effort}${newest}`;
}

// Default, then the levels the model lists. With no model, or one the host doesn't list, every level.
function effortHtml(levels: readonly Effort[]) {
  const now = settings.myraModel?.effort,
    rows = EFFORTS.filter(e => levels.includes(e))
      .map(e => radioRow(`data-effort="${e}"`, e === now, LEVELS[e]))
      .join(''),
    off = radioRow('data-effort="default"', now === undefined, DEFAULT),
    who = esc(window.myraName || 'Myra'),
    help = `How long ${who} thinks before answering. Higher is slower and uses more of your plan.`;
  return `<p id="mcModelHelp">${help}</p>${off}${rows}`;
}

// menuKeys keeps the pill's aria-expanded, whichever way the menu goes
function closeMenu() {
  menuEl()?.remove();
}

// Each part is Default or set, and Default for both is no setting at all.
function choose(provider: ProviderId, id: string | undefined, effort: Effort | undefined) {
  const choice = makeChoice(provider, id, effort);
  if (choice) settings.myraModel = choice;
  else delete settings.myraModel;
  if (choice && choice.provider !== DEFAULT_PROVIDER) settings.lastLocal = choice;
  applySettings();
  showPill();
  void lookForLocal();
  closeMenu();
  pill().focus();
}

// The effort stays as it is unless the model doesn't list it, and then it goes back to Default.
function pickModel(model?: Listed) {
  const effort = settings.myraModel?.effort,
    kept = effort && (!model || model.entry.efforts.includes(effort)) ? effort : undefined;
  choose(model?.provider ?? DEFAULT_PROVIDER, model?.entry.id, kept);
}

// one that can do nothing for Myra has its row and its reason, and isn't picked
function pickLocal(model: Listed) {
  if (!model.away && noteFor(model.entry, LOCAL_FIGURES)?.usable !== false) pickModel(model);
}

// the model stays whatever the host lists, so one it can't list yet is not lost by a change of effort
function pickEffort(effort: Effort | undefined) {
  const model = settings.myraModel;
  choose(model?.provider ?? DEFAULT_PROVIDER, model?.id, effort);
}

const FLYOUTS: Record<Fly, { label: string; html: () => string }> = {
  effort: { label: 'Effort', html: () => effortHtml(shown.find(isChosen)?.entry.efforts ?? EFFORTS) },
  local: {
    label: 'More models',
    html: () => localHtml(locals(), locals().find(isChosen)?.entry.id, LOCAL_FIGURES),
  },
};
const openRow = () => menuEl()?.querySelector<HTMLElement>('[data-fly][aria-expanded="true"]');

function closeFly() {
  const row = openRow();
  flyEl()?.remove();
  row?.setAttribute('aria-expanded', 'false');
  row?.focus();
}

// A key in the menu must not also reach the board's shortcuts, where a letter would pick a tool.
function shield(e: KeyboardEvent) {
  if (e.key !== 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
}

function openFly(m: HTMLElement, row: HTMLElement) {
  if (row.ariaDisabled === 'true') return;
  const same = openRow() === row;
  closeFly();
  if (same) return;
  // menuKeys takes the focused button for the one that opened it, and closing another flyout left the focus on its row
  row.focus();
  const { label, html } = FLYOUTS[row.dataset.fly === 'local' ? 'local' : 'effort'],
    fly = document.createElement('section');
  fly.className = 'row-menu mc-modelfly';
  // a row's tip stands clear of the rows beside it
  fly.dataset.tipZone = '';
  fly.dataset.tipAt = 'above';
  fly.setAttribute('aria-label', label);
  fly.setAttribute('aria-describedby', 'mcModelHelp');
  fly.innerHTML = html();
  m.appendChild(fly);
  openFlyout(fly, m);
  row.setAttribute('aria-expanded', 'true');
  menuKeys(fly);
  fly.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'Escape') {
      e.preventDefault();
      closeFly();
    }
    shield(e);
  });
  checkedIn(fly)?.focus();
}

function onKey(e: KeyboardEvent, m: HTMLElement) {
  const on = document.activeElement;
  if (e.key === 'Escape') {
    closeMenu();
    pill().focus();
  } else if (e.key === 'ArrowRight' && on instanceof HTMLElement && on.dataset.fly) {
    e.preventDefault();
    openFly(m, on);
  } else if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const model = claudes()[Number(e.key) - 1];
    if (e.key === '0' || model) pickModel(model);
  }
  shield(e);
}

function onClick(e: MouseEvent, m: HTMLElement) {
  const model = closestTo(e.target, '[data-model]'),
    level = closestTo(e.target, '[data-effort]'),
    here = closestTo(e.target, '[data-local]'),
    row = closestTo(e.target, '[data-fly]', HTMLElement),
    now = claudes()[Number(model?.dataset.model)],
    local = locals()[Number(here?.dataset.local)];
  if (model?.dataset.model === 'default') pickModel();
  else if (model && now) pickModel(now);
  else if (here && local) pickLocal(local);
  else if (level) pickEffort(EFFORTS.find(x => x === level.dataset.effort));
  else if (row) openFly(m, row);
}

// Asks the host for every provider's models, or one's, and keeps them. A slow local server holds up the answer that has
// everyone's, so a provider's list is replaced only by one that was asked for later. Claude Code's stays first, as the host
// has it, and a provider the answer doesn't name keeps the list it had.
let asks = 0;
const askedAt = new Map<ProviderId, number>();
export async function askModels(only?: ProviderId): Promise<ProviderModels[]> {
  const mine = ++asks,
    answer = await Fenmyr.models(only),
    newer = answer.filter(a => mine > (askedAt.get(a.provider) ?? 0));
  for (const { provider } of newer) askedAt.set(provider, mine);
  lists = [...lists.filter(l => !newer.some(a => a.provider === l.provider)), ...newer].sort(
    (a, b) => Number(b.provider === DEFAULT_PROVIDER) - Number(a.provider === DEFAULT_PROVIDER),
  );
  return answer;
}

async function openMenu() {
  // both keep their last answer when they fail, and a model the host can't list yet is still chosen by its id. A local
  // server can be slow to answer, and what it says then is in the menu the next time.
  const local = askModels('ollama').catch(() => []),
    late = new Promise(done => setTimeout(done, LOCAL_WAIT));
  await askModels(DEFAULT_PROVIDER).catch(() => []);
  await Promise.race([local, late]);
  if (menuEl()) return;
  showPill();
  takeShown();
  const m = document.createElement('div');
  m.id = 'mcModelMenu';
  m.className = 'row-menu mc-modelmenu';
  m.setAttribute('aria-label', 'Model and effort');
  m.innerHTML = menuHtml();
  if (m.querySelector('#mcModelNewest')) m.setAttribute('aria-describedby', 'mcModelNewest');
  document.body.appendChild(m);
  openAbove(m, pill());
  menuKeys(m);
  m.addEventListener('keydown', e => onKey(e, m));
  m.addEventListener('click', e => onClick(e, m));
  checkedIn(m)?.focus();
}

// Whether this session has had an answer from the host to check the saved model against. An answer that says nothing
// leaves it false, so the next chat open or Myra call asks again.
let verified = false;
let asking: Promise<void> | undefined;

async function verify() {
  const choice = settings.myraModel;
  if (!choice) return;
  // a local choice that couldn't be read names no model
  if (choice.id === '') {
    verified = true;
    reply('I can’t tell which local model you picked. Pick one from my model menu, and I’ll run on it.', 8000);
    return;
  }
  let answer: ProviderModels[] = [];
  try {
    answer = await askModels(choice.provider);
    // ignores on purpose: nothing came back, so nothing is known about the model
  } catch {}
  const standing = listing(answer, choice);
  if (standing === 'unknown') return;
  verified = true;
  // a model picked from the menu while the host was answering is a fresh choice from a fresh list
  if (standing === 'listed' || settings.myraModel !== choice) return showPill();
  // a local choice stays, since without one the next call would send the board to Claude
  if (choice.provider !== DEFAULT_PROVIDER) {
    showPill();
    reply(`Ollama no longer has ${choice.id}. Pick another from my model menu.`, 8000);
    return;
  }
  delete settings.myraModel;
  applySettings();
  showPill();
  // Clearing the choice is what keeps this to one line. She picks no other model, since only the person chooses one.
  reply(`I couldn’t find ${choice.id} any more, so I’m using Claude Code’s default until you pick another.`, 8000);
}

/** Checks the saved model against the host's list the first time a chat opens or a call to Claude Code is about to go
 *  out. One of Claude's that is gone is cleared, a local one stays, and Myra says so once. Returns the check while it runs,
 *  so a call can wait for it, and nothing once the session has been checked or there is no choice, board or line to say it
 *  on. */
export function checkSavedModel(): Promise<void> | undefined {
  if (verified || !settings.myraModel || !session.board) return undefined;
  return (asking ??= verify().finally(() => {
    asking = undefined;
  }));
}

// A call to Claude Code on Default can teach the host the window Default runs with. The fit of what Myra is sent and the
// board chip both read it from these lists, so they are asked for again after each call and the strip is drawn from them.
// Only Claude's are, since her answer waits for this and a local server may be slow. After an answer of no providers, or a
// failure, the lists stay.
async function refreshLists() {
  void lookForLocal();
  const before = JSON.stringify(lists);
  try {
    await askModels(DEFAULT_PROVIDER);
    // ignores on purpose: the lists held stand
  } catch {}
  if (JSON.stringify(lists) === before) return;
  showPill();
  renderSees();
}

export function initModelPicker() {
  // a local call's own failure says what is wrong with its model, with a way on
  checkBeforeClaude(() => (localFor() ? undefined : checkSavedModel()));
  void lookForLocal();
  addEventListener('focus', () => void lookForLocal());
  refreshAfterClaude(refreshLists);
  showPill();
  pill().onclick = () => (menuEl() ? closeMenu() : void openMenu());
  closeOnOutsidePress('#mcModel, #mcModelMenu', () => !!menuEl(), closeMenu);
  // the names come from the host, so the pill reads a saved model by its id until they arrive
  void askModels().then(
    showPill,
    // ignores on purpose: the pill reads a saved model by its id until the names arrive, and the host logs a call
    // that fails
    () => {},
  );
}
