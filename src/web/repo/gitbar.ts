import { boardCount } from '../../shared/boardCopy.ts';
import { homeOf } from '../../shared/boardHome.ts';
import type { Project } from '../../shared/model.ts';
import type { GitChange, GitStatus, KeptAside } from '../../shared/ops.ts';
import { BOARD_HOME, folderName, githubOf, inCommit, PROTOTYPES } from '../../shared/repos.ts';
import { $ } from '../core/dom.ts';
import { appState, session } from '../core/state.ts';
import { boardMenu, type MenuItem, when } from '../features/export.ts';
import { homeAt, openHome } from '../library/home.ts';
import { setExpanded } from '../myra/chatExpand.ts';
import { myraOpen } from '../myra/chatWindow.ts';
import { closestTo, esc } from '../ui/dom.ts';
import { openPlace, scopeOf } from './codeFolder.ts';
import { gitAction, isPulling } from './gitActions.ts';
import { KEPT_BOARDS } from './keptWords.ts';
import { nextStep } from './nextStep.ts';
import { plural, readOthers, readRepo } from './states.ts';

// The git bar sits in Myra's chat, above her input. Line one is the branch; line two is what this computer hasn't
// committed yet, then whether GitHub has every commit. The two are separate questions, so each says plainly which one it
// answers. Commit stays on the bar, and Push or Pull joins it, lit, while it is the next step (nextStep.ts). The repo's
// name, Push, Pull and GitHub are in its More menu, whose items stay the same as the next step comes and goes, since a
// change to them closes it.
type Repo = Extract<GitStatus, { kind: 'repo' }>;

// where the commits stand against GitHub
function syncOf(s: Repo) {
  if (!s.head) return { text: 'No commits yet', icon: '', tip: 'Commit to start this repo’s history.' };
  if (!s.remotes.length) return { text: 'Not on GitHub', icon: '', tip: 'This repo is only on this computer.' };
  if (!s.upstream) return { text: 'Not pushed yet', icon: 'cloud-up', tip: 'GitHub doesn’t have this branch yet.' };
  const parts = [s.ahead ? `${plural(s.ahead, 'commit')} to push` : '', s.behind ? `${s.behind} to pull` : ''].filter(
    Boolean,
  );
  return parts.length
    ? {
        text: parts.join(' · '),
        icon: 'cloud-up',
        tip: 'Commits that GitHub and this computer don’t share yet.',
      }
    : {
        text: 'GitHub has every commit',
        icon: 'cloud-check',
        tip: 'Changes you haven’t committed stay on this computer.',
      };
}

// off a prototype, the count is every prototype's, and says so: the board in view is not in the repo
// a project's count says its boards apart from its files, so a board waiting to go in is plain to see
function changesOf(changed: GitChange[], isPrototype: boolean) {
  const boards = isPrototype ? 0 : boardCount(changed),
    files = changed.length - boards,
    parts = [files ? plural(files, 'file') : '', boards ? plural(boards, 'board') : ''].filter(Boolean);
  if (isPrototype) return parts.length ? `${parts.join(' and ')} not committed` : 'Everything committed';
  return parts.length ? `Project: ${parts.join(' and ')} not committed` : 'Project: everything committed';
}

// whether the boards in view go in the repo, for the count's tip
function boardsKept() {
  if (homeAt) return 'Boards go in the repo, except those in Not synced.';
  const lib = { projects: appState.projects, folders: appState.folders },
    id = session.board?.id ?? '';
  return homeOf(lib, appState.boardList, id).kind === 'repo'
    ? 'This board is kept in the repo.'
    : 'This board is kept on this computer, not in the repo.';
}

// the repo on GitHub: the project's own link, else where origin points; null when it isn't on GitHub
function onGitHub(s: Repo) {
  const linked = appState.projects.find(p => p.repo?.path === s.root)?.repo?.github,
    origin = s.remotes.find(r => r.name === 'origin')?.url ?? '';
  return linked ?? githubOf(origin);
}

// More opens over the thread, ending just above its button, so the input stays in view. It's laid out at the corner
// first, where nothing squeezes it, so its width is its own. Its heading names the repo, and names the menu for a
// screen reader. `items` says what it offers, so a redraw can tell whether it still offers that.
function openMore(at: Element, heading: string, more: MenuItem[], items: string) {
  boardMenu({ clientX: 0, clientY: 0 }, more);
  const m = $('rowMenu');
  m.insertAdjacentHTML('afterbegin', heading);
  m.setAttribute('aria-labelledby', 'pgWhere');
  m.dataset.items = items;
  placeMore(m, at);
}

function placeMore(m: HTMLElement, at: Element) {
  const r = at.getBoundingClientRect();
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
  m.style.top = `${Math.max(8, r.top - m.offsetHeight - 6)}px`;
}

// The bar is read again often (the preview starting, the window coming back, a build or a fetch landing), mostly to the
// same result, so it's only redrawn when it or More's items change. Its words can change while More is open, as a file
// or a board of the repo is written, and More stays open under the pointer with its own button, which knows it is open,
// unless what it offers changed. That closes it, as its items are out of date. A keyboard user stays on the button they
// were on, or on More when they were in a menu that closed.
const drawn = new WeakMap<Element, string>();
function draw(el: HTMLElement, html: string, items = '') {
  const both = `${html}\n${items}`;
  if (drawn.get(el) === both) return;
  drawn.set(el, both);
  const menu = document.querySelector<HTMLElement>('#rowMenu[aria-labelledby="pgWhere"]'),
    keep = items !== '' && menu?.dataset.items === items,
    opener = keep ? el.querySelector('[data-git="more"]') : null,
    on = document.activeElement,
    inMenu = menu?.contains(on) ?? false,
    focused = inMenu ? (keep ? '' : 'more') : el.contains(on) ? closestTo(on, '[data-git]')?.dataset.git : '';
  if (!keep) menu?.remove();
  el.innerHTML = html;
  if (opener) el.querySelector('[data-git="more"]')?.replaceWith(opener);
  if (menu && opener) placeMore(menu, opener);
  if (!focused) return;
  // a Push or Pull that has done its work is gone, and Commit is always there
  const same = el.querySelector<HTMLElement>(`[data-git="${focused}"]`);
  (same ?? el.querySelector<HTMLElement>('[data-git="commit"]'))?.focus();
}

// The next step's button: Pull says how many commits wait, and both name the branch or the number in their tooltip. It
// stays while a pull runs, and says so.
function nextButton(s: Repo) {
  const next = nextStep(s);
  if (!next) return '';
  const { kind } = next,
    busy = kind === 'pull' && isPulling(s.root) ? 'true' : 'false',
    label = kind === 'pull' ? `Pull ${next.commits}` : 'Push',
    tip = esc(kind === 'pull' ? `Pull ${plural(next.commits, 'commit')} from GitHub` : `Push ${s.branch} to GitHub`);
  return `<button class="pv-btn hot pg-next" data-git="${kind}" aria-busy="${busy}"
    data-tip="${tip}" aria-label="${tip}">${label}</button>`;
}

// Puts the bar in Myra's chat, between the thread and the input's height grip. It shows on every board of a
// linked project and on the project's Home.
export function initGitBar() {
  const el = document.createElement('div');
  el.className = 'pr-git';
  el.id = 'prGit';
  $('mcList').after(el);
  // files change outside Fenmyr too (an editor, a terminal commit), so coming back to the window reads the repo again
  addEventListener('focus', () => {
    void renderGitBar();
    readOthers(openPlace()?.root);
  });
}

// several reads overlap (the board opening, the preview starting, a fetch landing) and git can answer them out of order,
// so only the newest draws: an older answer would put back counts from before a fetch and close a More menu just opened
let reads = 0;

// The bar takes its room from the thread, so a thread read to its end stays there. Called once the bar is drawn, when
// its height is known.
function show(el: HTMLElement, on: boolean) {
  if (el.classList.contains('on') === on) return;
  const list = $('mcList'),
    atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 4;
  el.classList.toggle('on', on);
  if (atEnd) list.scrollTop = list.scrollHeight;
}

// the folder in Fenmyr's that keeps this repo's boards that couldn't be put back after a pull, if there is one
async function keptFor(root: string) {
  const all = await Fenmyr.keptAside().catch((): KeptAside[] => []);
  return all.flatMap(k => (k.kind === 'repoBoards' && k.root === root ? [k] : []))[0];
}

/** Draws the bar for the project in view, from what git says of its repo now. */
export async function renderGitBar() {
  const read = ++reads,
    el = $('prGit'),
    here = openPlace();
  if (!here) {
    // a prototype can't be built without a repo, so it says what's missing; any other board needs none
    const unlinked = !homeAt && session.board?.kind === 'prototype';
    if (unlinked) draw(el, '<span class="pg-warn">This prototype’s project isn’t linked to a repo.</span>');
    show(el, unlinked);
    return;
  }
  const { root } = here;
  // another project's branch never shows while this one's is read
  if (el.dataset.root !== root) show(el, false);
  const [s, kept] = await Promise.all([readRepo(root), keptFor(root)]);
  if (read !== reads) return;
  el.dataset.root = root;
  if (s?.kind !== 'repo') {
    const where = esc(root);
    draw(el, `<span class="pg-warn">Git can’t read the repo at ${where}.</span>`);
    show(el, true);
    return;
  }
  const mine = s.changed.filter(c => inCommit(scopeOf(here), c.path)),
    elsewhere = s.changed.length - mine.length,
    sync = syncOf(s);
  const name = folderName(s.root),
    repo = esc(name),
    where = esc(s.root),
    repoTip = esc(`${name} · ${s.root}`),
    branch = esc(s.branch ?? 'no branch'),
    branchIcon = Icon('git-branch', { size: 14 }),
    changes = changesOf(mine, here.proto !== null),
    changesTip = esc(
      [
        here.proto
          ? 'Files in this prototype that changed since its last commit.'
          : `Files in ${name}/${PROTOTYPES} and boards in ${name}/${BOARD_HOME.top} that changed since the last commit.`,
        elsewhere ? `${plural(elsewhere, 'other file')} changed elsewhere in the repo.` : '',
        here.proto ? '' : boardsKept(),
      ]
        .filter(Boolean)
        .join(' '),
    ),
    syncText = esc(sync.text),
    syncTip = esc(sync.tip),
    syncIcon = sync.icon ? Icon(sync.icon, { size: 13 }) : '',
    next = nextButton(s),
    commitIcon = Icon('git-commit', { size: 14 }),
    moreIcon = Icon('more', { size: 15 }),
    gh = onGitHub(s),
    hub = gh ? `https://github.com/${gh.owner}/${gh.name}` : '',
    ghName = gh ? esc(`${gh.owner}/${gh.name}`) : '',
    behind = s.behind,
    push = s.branch ? `Push ${branch} to GitHub` : 'Push to GitHub',
    keptWords = esc(KEPT_BOARDS),
    keptButton = '<button class="pv-btn" data-git="kept">Show folder</button>',
    keptLine = kept ? `<span class="pg-kept"><span>${keptWords}</span>${keptButton}</span>` : '',
    heading = `<span class="pg-where" id="pgWhere" aria-hidden="true"><b>${repo}</b><small>${where}</small></span>`;
  // with no remote, line two already says it isn't on GitHub, so there's nowhere to push
  const actions: MenuItem[] = [
    ...when(s.remotes.length > 0, [{ label: push, run: () => gitAction('push') }]),
    ...when(behind > 0, [{ label: `Pull ${behind} from GitHub`, run: () => gitAction('pull') }]),
    ...when(!!hub, [{ label: `Open ${ghName} on GitHub`, run: () => Fenmyr.openURL(hub) }]),
  ];
  const more = when(actions.length > 0, ['-', ...actions]),
    items = [heading, ...more.map(it => (it === '-' ? it : it.label))].join('\n');
  draw(
    el,
    `<span class="pg-ic">${branchIcon}</span><b class="pg-branch" data-tip="${repoTip}">${branch}</b><span class="pg-state"><span data-tip="${changesTip}">${changes}</span> · <span data-tip="${syncTip}">${syncIcon}${syncText}</span></span><span class="pg-acts">${next}<button class="pv-btn pg-commit" data-git="commit">${commitIcon}Commit</button><button class="pv-btn pg-more" data-git="more" data-tip="More git actions" aria-label="More git actions" aria-haspopup="menu" aria-expanded="false">${moreIcon}</button></span>${keptLine}`,
    items,
  );
  show(el, true);
  el.onclick = e => {
    const at = closestTo(e.target, '[data-git]'),
      a = at?.dataset.git;
    if (at && a === 'more') openMore(at, heading, more, items);
    else if (a === 'kept') void Fenmyr.reveal(kept?.path);
    else if (a) void gitAction(a);
  };
  if (finding) found(el);
}

// how long the bar stays tinted after a press on a project's mark
const FOUND_MS = 1400;
// a press on a mark is waiting for the bar to be drawn
let finding = false,
  foundT: ReturnType<typeof setTimeout> | undefined;

// The bar may have been in view all along, as it is on a prototype board, so a tint says where it is, and the cursor
// goes to its Commit.
function found(el: HTMLElement) {
  finding = false;
  el.querySelector<HTMLElement>('[data-git="commit"]')?.focus();
  el.classList.add('found');
  clearTimeout(foundT);
  foundT = setTimeout(() => el.classList.remove('found'), FOUND_MS);
}

/** Opens Myra's chat at a project's git bar. The bar is about the project in view, so another project is opened in Home. */
export function openGitBar(p: Project) {
  if (openPlace()?.project.id !== p.id) openHome(`project:${p.id}`);
  myraOpen(true);
  // the bar steps aside while the input is expanded
  setExpanded(false);
  finding = true;
  void renderGitBar();
}

/** A repo's files or commits changed: the bar is drawn again when that project is in view, and its mark either way. */
export const repoChanged = (root: string) => (openPlace()?.root === root ? renderGitBar() : readRepo(root));
