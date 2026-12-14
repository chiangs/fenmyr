import type { Project } from '../../shared/model.ts';
import type { MyraReply } from '../../shared/myraReply.ts';
import { DEVICES } from '../../shared/repos.ts';
import { $ } from '../core/dom.ts';
import { appState, session } from '../core/state.ts';
import { type SayAction, say } from '../myra/say.ts';
import { setTab } from '../settings/colors.ts';
import { homeProject, placeOf, type RepoPlace, wholeRepo } from './codeFolder.ts';
import { askCommit, askPull, askPush } from './gitActions.ts';
import { linkRepo } from './link.ts';
import { createPrototype, newPrototypingFolder } from './prototypes.ts';

// Linking needs the person to choose a folder, so Myra can't do it herself: she offers a button that opens the right screen.
export function repoActs(r: MyraReply): SayAction[] {
  const acts: SayAction[] = [];
  const wanted = r.openRepo?.trim().toLowerCase();
  const p = wanted ? appState.projects.find(x => x.name.trim().toLowerCase() === wanted) : undefined;
  if (p)
    acts.push({
      label: p.repo ? `Open “${p.name}”’s repo ✦` : `Link “${p.name}” to a repo ✦`,
      cls: 'next',
      run: () => linkRepo(p),
    });
  if (r.gitSetup)
    acts.push({
      label: 'Set up git and GitHub ✦',
      cls: 'next',
      run: () => {
        $('gearBtn').click();
        setTab('connections');
      },
    });
  return acts;
}

const same = (a: string | undefined, b: string | undefined) =>
  !!a && a.trim().toLowerCase() === b?.trim().toLowerCase();

// the project she names, else the open board's
export function projectFor(name: string | undefined) {
  const here = appState.folders.find(f => f.id === session.board?.folder);
  return appState.projects.find(x => same(x.name, name)) ?? appState.projects.find(x => x.id === here?.project);
}

// Where she means git to act. With no project named, the one Home shows, else the open board's. A project that is named
// and not found is never taken for another, since a commit would land in the wrong repo.
function gitPlace(name: string | undefined): RepoPlace | Project | null {
  const shown = homeProject(),
    here = shown ? wholeRepo(shown) : placeOf(session.board);
  if (!name?.trim()) return here ?? shown ?? projectFor(undefined) ?? null;
  // the place in view keeps its open prototype, whose own changes are what a commit there takes
  if (here && same(here.project.name, name)) return here;
  const project = appState.projects.find(p => same(p.name, name)) ?? null;
  return wholeRepo(project) ?? project;
}

/** Myra's "git": `ask` puts the question once her line is in. A project with no repo gets the button that links one. */
export function gitWanted(w: NonNullable<MyraReply['git']>): { acts: SayAction[]; ask?: () => void } {
  const at = gitPlace(w.project);
  if (!at) {
    const name = w.project?.trim(),
      line = name ? `I can’t find a project called “${name}”.` : 'Which project is it for?';
    return { acts: [], ask: () => say(line, 6000) };
  }
  if (!('root' in at))
    return { acts: [{ label: `Link “${at.name}” to a repo ✦`, cls: 'next', run: () => linkRepo(at) }] };
  const asks: Record<string, () => unknown> = {
    commit: () => askCommit(at, w.message ?? ''),
    push: () => askPush(at),
    pull: () => askPull(at),
  };
  return { acts: [], ask: asks[w.action ?? ''] };
}

// the prototyping folder she names, else the project's first, else a new one
export async function prototypingFolder(p: Project, name: string | undefined) {
  const folders = appState.folders.filter(f => f.project === p.id && f.kind === 'prototyping');
  return folders.find(x => same(x.name, name)) ?? folders[0] ?? (await newPrototypingFolder(p));
}

// Myra's "newPrototype", set once the person has said what it's for, the device and the stack: the app makes it in
// the project named (or the open board's), in the prototyping folder named (or the first, or a new one).
export async function applyNewPrototype(w: NonNullable<MyraReply['newPrototype']>): Promise<SayAction[]> {
  const name = w.name?.trim();
  if (!name) return [];
  const p = projectFor(w.project);
  if (!p) {
    say('Which project is it for? I’ll make it there.', 6000);
    return [];
  }
  const root = p.repo?.path;
  if (!root) return [{ label: `Link “${p.name}” to a repo ✦`, cls: 'next', run: () => linkRepo(p) }];
  const f = await prototypingFolder(p, w.folder);
  if (!f) return [];
  const device = DEVICES.find(d => d === w.device),
    purpose = w.purpose?.trim();
  await createPrototype(f, root, {
    name,
    // a process is always React, so a stack she names with it is dropped
    stack: w.stack === 'html' && w.kind !== 'process' ? 'html' : 'react',
    ...(w.kind === 'process' ? { kind: 'process' as const } : {}),
    ...(purpose ? { purpose } : {}),
    ...(device ? { device } : {}),
  });
  return [];
}
