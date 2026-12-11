import type { Card, Project } from '../../shared/model.ts';
import { looksLikeProcess } from '../../shared/processSeed.ts';
import { freshCopies, gathered } from '../canvas/clipboard.ts';
import { appState, session } from '../core/state.ts';
import { createProject, currentPlace } from '../library/create.ts';
import { chirp } from '../myra/say.ts';
import { child, closestTo, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { inSection } from '../wireframe/sections.ts';
import { linkRepo } from './link.ts';
import { readyToBuild } from './needs.ts';
import { newPrototypeIn, newPrototypingFolder, type Seed } from './prototypes.ts';

// Starting a prototype from anywhere, in one go: the project's repo (linked first if it has none), its prototyping
// folder (made if it has none), then the prototype's name. Every way in starts here.
async function startPrototype(first: Project, seed?: Seed): Promise<void> {
  const p = appState.projects.find(x => x.id === first.id) ?? first;
  if (!p.repo) return linkRepo(p, () => startPrototype(p, seed));
  const f =
    appState.folders.find(x => x.project === p.id && x.kind === 'prototyping') ?? (await newPrototypingFolder(p));
  if (f) newPrototypeIn(f, seed, '', seed && looksLikeProcess(seed) ? 'process' : undefined);
}

// What Prototype this and Myra's offer bring from a board: the cards picked and, for each section, what sits in it, down
// through sections inside sections. Copy and paste still copy a section alone.
export function withSections(picked: Card[]): Card[] {
  const ids = new Set<string>();
  const take = (c: Card) => {
    if (ids.has(c.id)) return;
    ids.add(c.id);
    if (c.type === 'section') inSection(c).forEach(take);
  };
  picked.forEach(take);
  // as they sit on the board, so a section stays behind what it holds
  return session.board.cards.filter(c => ids.has(c.id));
}

// copies of the picked cards with what their sections hold, and the wires between them, with new ids
export const seedFrom = (picked: Card[]) => freshCopies(withSections(picked));

// whether the picked cards, with what their sections hold, read as a process
export const readsAsProcess = (picked: Card[]) => looksLikeProcess(gathered(withSections(picked)));

// Prototype this: copies of these cards (frames bring their pieces, sections what sits in them) start a new prototype, in
// this board's project, a process when they read as one
export const prototypeThis = (cards: Card[]) => startPrototypeHere(seedFrom(cards));

// the project the person is in, or one they choose, once Myra can build
export function startPrototypeHere(seed?: Seed) {
  if (!readyToBuild(() => startPrototypeHere(seed))) return;
  const here = appState.projects.find(x => x.id === currentPlace().project);
  if (here) {
    void startPrototype(here, seed);
    return;
  }
  pickProject(p => startPrototype(p, seed));
}

// Which project a prototype is for: one of theirs, or a new one, which then goes on to `then`. Cancel does nothing.
export function pickProject(then: (p: Project) => unknown) {
  const rows = appState.projects
    .map(p => {
      const id = esc(p.id),
        name = esc(p.name),
        note = p.repo ? '' : '<small>sets up a repo first</small>';
      return `<button class="set-btn" data-project="${id}">${name}${note}</button>`;
    })
    .join('');
  const d = showDialog(`<div class="tdlg sp" role="dialog"><h3>Which project is it for?</h3>
    <p class="set-note">A prototype’s code lives in its project’s repo.</p>
    <div class="sp-list">${rows}<button class="set-btn" data-project="new">A new project</button></div>
    <div class="tdlg-btns"><button class="set-btn" data-project="">Cancel</button></div></div>`);
  child(d, '.sp-list button').focus();
  d.onclick = async e => {
    const id = closestTo(e.target, '[data-project]')?.dataset.project;
    if (e.target !== d && id === undefined) return;
    d.remove();
    if (!id) return;
    if (id !== 'new') {
      const p = appState.projects.find(x => x.id === id);
      return p ? then(p) : undefined;
    }
    return then(await createProject());
  };
  d.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') d.remove();
  };
}

const TIPPED = 'fenmyr:prototypeTip';

// A board's second wireframe screen: Myra mentions prototypes, once per project (or once for boards in none)
export function screenTip() {
  const b = session.board;
  if (b.kind === 'prototype' || b.cards.filter(c => c.type === 'screen').length < 2) return;
  const where = currentPlace().project ?? 'none';
  let told: unknown = [];
  try {
    told = JSON.parse(localStorage.getItem(TIPPED) || '[]');
    // ignores on purpose: storage can be blocked; with nothing on record, the tip may show again
  } catch {}
  const seen = Array.isArray(told) ? told.filter(x => typeof x === 'string') : [];
  if (seen.includes(where)) return;
  try {
    localStorage.setItem(TIPPED, JSON.stringify([...seen, where]));
    // ignores on purpose: storage can be blocked or full; the tip comes again next time
  } catch {}
  chirp('Want to see these working? I can turn them into a clickable prototype ✦', 12000, [
    {
      label: 'Prototype these screens',
      cls: 'next',
      run: () => prototypeThis(session.board.cards.filter(c => c.type === 'screen')),
    },
    { label: 'Not now', quiet: true, run: () => {} },
  ]);
}
