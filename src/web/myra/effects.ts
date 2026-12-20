import { actsNotSynced, dropMark } from '../../shared/boardHome.ts';
import type { SketchGuess } from '../../shared/chat.ts';
import type { Card } from '../../shared/model.ts';
import {
  boardsToMake,
  type FolderWish,
  foldersToMake,
  type MyraReply,
  projectsToMake,
  type Wanted,
} from '../../shared/myraReply.ts';
import type { TriedChange } from '../../shared/triedChanges.ts';
import { type PictureLeft, type VibeReading, vibeNow } from '../../shared/vibe.ts';
import { offerFill, spotsIn } from '../cards/imageFill.ts';
import { appState, session, stillOn } from '../core/state.ts';
import { buildTplPick, freeName, myTpls, saveAsTemplate } from '../features/templates.ts';
import { startTimer, stopTimer, timer } from '../features/timer.ts';
import { loadLib } from '../library/nesting.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { byName, findFolder, saveLib } from '../library/tree.ts';
import { startBuild } from '../proto/build.ts';
import { liveOf } from '../proto/buildSlot.ts';
import { askInstall } from '../proto/install.ts';
import { offerLook } from '../proto/keepLook.ts';
import { applyNewPrototype, gitWanted } from '../repo/myra.ts';
import { animIntent, animName, playAnim } from './anim.ts';
import type { HeldReply } from './applyTypes.ts';
import { animAskedAt, timerAskedAt } from './chat.ts';
import { fileFolders, makeBoards, makeFolders, moveBoards, startProject } from './makeInLibrary.ts';
import type { SayAction } from './say.ts';
import { holdReading } from './vibeHeld.ts';

type Part<K extends keyof MyraReply> = NonNullable<MyraReply[K]>;
// What a reply does away from the board, in the order it runs once the board has changed.
export type Effect =
  | { kind: 'stopTimer' }
  | { kind: 'timer'; secs: number; purpose: string }
  | { kind: 'animate'; name: string; asked: boolean }
  | { kind: 'library'; projects: MyraReply['projects']; folders: MyraReply['folders']; make: Wanted<FolderWish> }
  | { kind: 'saveTemplate'; spec: Part<'saveTemplate'> }
  | { kind: 'editTemplate'; spec: Part<'editTemplate'> }
  | { kind: 'offerFill'; screens: number }
  | { kind: 'newPrototype'; want: Part<'newPrototype'> }
  | {
      kind: 'build';
      request: string;
      cards: readonly string[];
      vibe: { reading: string } | null;
      tries: readonly TriedChange[] | undefined;
      guessed: readonly SketchGuess[] | undefined;
    }
  | { kind: 'vibe'; board: string; reading: VibeReading; offered: MyraReply['offerPrototype']; left: PictureLeft }
  | { kind: 'keepLook' }
  | { kind: 'git'; want: Part<'git'> }
  | { kind: 'install'; packages: string[] }
  | { kind: 'boards'; wish: Wanted<string> }
  | { kind: 'newProject'; wish: Wanted<string> };

// someone who just asked for a timer or an animation in words got it already; her own pick waits
const askedLately = (at: number) => Date.now() - at <= 30000;

export function effectsOf({ reply: r, q, ctx }: HeldReply): Effect[] {
  const out: Effect[] = [];
  if (r.stopTimer) out.push({ kind: 'stopTimer' });
  const secs = Math.round((r.timer?.minutes ?? 0) * 60 + (r.timer?.seconds ?? 0));
  if (r.timer && secs >= 1 && secs <= 36000)
    out.push({ kind: 'timer', secs, purpose: String(r.timer.purpose || '').slice(0, 60) });
  // confetti only when the sentence asked for it
  const name = animName(r.animate),
    intent = animIntent(q);
  if (name && (name !== 'party' || intent === 'party')) out.push({ kind: 'animate', name, asked: !!intent });
  if (r.folders || r.projects?.rename)
    out.push({ kind: 'library', projects: r.projects, folders: r.folders, make: foldersToMake(r) });
  if (r.saveTemplate) out.push({ kind: 'saveTemplate', spec: r.saveTemplate });
  if (r.editTemplate) out.push({ kind: 'editTemplate', spec: r.editTemplate });
  if (r.screens?.length) out.push({ kind: 'offerFill', screens: r.screens.length });
  if (r.newPrototype) out.push({ kind: 'newPrototype', want: r.newPrototype });
  // the pictures the ask left out are in its context use: images past the most a message takes, and ones too big to send
  const left = { over: ctx.use?.pictures ?? [], tooBig: ctx.use?.tooBig ?? [] };
  // a reading waits behind Build it, or under her offer of a prototype board, so a build in the same reply is not started
  if (r.vibe) out.push({ kind: 'vibe', board: session.board.id, reading: r.vibe, offered: r.offerPrototype, left });
  else if (r.build?.request && !ctx.sees.questions) {
    // a build after a vibe build stays one, with her last reading, until she is asked to follow the design
    const vibe = r.build.followDesign ? null : vibeNow(session.board.chat ?? [], b => liveOf(b) !== null);
    out.push({
      kind: 'build',
      request: r.build.request,
      cards: ctx.sees.sel,
      vibe,
      tries: ctx.sees.tries,
      guessed: r.nameSketches,
    });
  }
  if (r.keepLook === true) out.push({ kind: 'keepLook' });
  if (r.git?.action) out.push({ kind: 'git', want: r.git });
  if (r.install?.packages?.length) out.push({ kind: 'install', packages: r.install.packages });
  // last, since each new board opens and the effects before it work on the board she was asked on
  const boards = boardsToMake(r),
    projects = projectsToMake(r);
  if (boards.items.length) out.push({ kind: 'boards', wish: boards });
  if (projects.items.length) out.push({ kind: 'newProject', wish: projects });
  return out;
}

// What effects hand back: the buttons they offer under her line, what she says of the library she has changed, and what
// starts once her line is in.
type Out = { acts: SayAction[]; told: string[]; later: (() => void)[] };

// Runs them in order, each on its own, so one that fails costs only itself. Returns what they hand back, with a
// sentence for each that failed, naming what she tried in plain words rather than the system's error. `later`: a build,
// whose block follows the line that says she's writing it or that it waits its turn. `touched`: the cards the reply
// made, moved or edited, in the order it did so.
export async function runEffects(effects: readonly Effect[], touched: readonly Card[]) {
  const out: Out = { acts: [], told: [], later: [] },
    failed: string[] = [];
  for (const e of effects)
    try {
      await runEffect(e, touched, out);
    } catch {
      failed.push(`I couldn’t ${tried(e)}.`);
    }
  return { ...out, failed };
}

async function runEffect(e: Effect, touched: readonly Card[], out: Out) {
  switch (e.kind) {
    case 'stopTimer':
      if (timer && !askedLately(timerAskedAt)) stopTimer(false);
      break;
    case 'timer':
      if (!askedLately(timerAskedAt)) startTimer({ secs: e.secs, purpose: e.purpose }, false, true);
      break;
    case 'animate':
      // her own pick about once per ten minutes, or the one the sentence asked for
      if (!askedLately(animAskedAt) && (Date.now() - appState.aiAnimAt > 600000 || e.asked))
        if (playAnim(e.name, false)) appState.aiAnimAt = Date.now();
      break;
    case 'library':
      await sortLibrary(e, out.told);
      break;
    case 'saveTemplate': {
      const o = e.spec,
        ids = o.ids?.length ? o.ids : o.fromNew ? touched.map(c => c.id) : null;
      await saveAsTemplate(o.name, ids, { desc: o.description, mode: o.mode });
      break;
    }
    case 'editTemplate': {
      const o = e.spec,
        t = myTpls.find(x => x.name.toLowerCase() === String(o.name || '').toLowerCase());
      if (!t) break;
      if (o.newName) t.name = freeName(o.newName, t.id);
      if (o.description != null) t.desc = String(o.description).slice(0, 140);
      if (o.mode === 'new' || o.mode === 'add') t.mode = o.mode;
      await Fenmyr.saveTemplate(t);
      buildTplPick();
      break;
    }
    case 'offerFill': {
      // the screens she just made, so not those of a board opened meanwhile
      const boardId = session.board.id;
      setTimeout(() => {
        if (stillOn(boardId))
          offerFill(spotsIn(session.board.cards.filter(c => c.type === 'screen').slice(-e.screens)));
      }, 1500);
      break;
    }
    case 'newPrototype':
      out.acts.push(...(await applyNewPrototype(e.want)));
      break;
    case 'build':
      out.later.push(
        () =>
          void startBuild(e.request, e.cards, {
            ...(e.vibe ? { vibe: e.vibe } : {}),
            ...(e.tries ? { tries: e.tries } : {}),
            ...(e.guessed ? { guessed: e.guessed } : {}),
          }),
      );
      break;
    case 'vibe':
      out.later.push(() => holdReading(e.board, e.reading, e.offered, e.left));
      break;
    case 'keepLook':
      // after her line, which says what she heard, so the offer comes under it
      out.later.push(() => offerLook(true));
      break;
    case 'git': {
      const { acts, ask } = gitWanted(e.want);
      out.acts.push(...acts);
      // after her line, which the question follows from
      if (ask) out.later.push(ask);
      break;
    }
    case 'install':
      askInstall(e.packages);
      break;
    case 'boards':
      await makeBoards(e.wish, out.told);
      break;
    case 'newProject':
      startProject(e.wish, out.told);
      break;
    default: {
      const unhandled: never = e;
      return unhandled;
    }
  }
}

const named = (name: string | undefined) => (name ? ` “${name}”` : '');

// what she set out to do, for her line when it failed
function tried(e: Effect): string {
  switch (e.kind) {
    case 'stopTimer':
      return 'stop the timer';
    case 'timer':
      return 'start the timer';
    case 'animate':
      return 'do my animation';
    case 'library':
      return 'sort your projects and folders';
    case 'saveTemplate':
      return `save the template${named(e.spec.name)}`;
    case 'editTemplate':
      return `change the template${named(e.spec.name)}`;
    case 'offerFill':
      return 'offer to fill the screens';
    case 'newPrototype':
      return `make the prototype${named(e.want.name)}`;
    case 'build':
      return 'start the build';
    case 'vibe':
      return 'show my reading';
    case 'keepLook':
      return 'offer to keep the look';
    case 'git':
      return 'ask about the repo';
    case 'install':
      return 'ask about installing packages';
    case 'boards': {
      const [only] = e.wish.items;
      return e.wish.items.length === 1 ? `make the board${named(only)}` : 'make the boards';
    }
    case 'newProject':
      return 'open the New project dialog';
    default: {
      const unhandled: never = e;
      return unhandled;
    }
  }
}

async function sortLibrary({ projects: pr, folders: fo, make }: Extract<Effect, { kind: 'library' }>, told: string[]) {
  await loadLib();
  for (const o of pr?.rename ?? []) {
    const x = byName(appState.projects, o.from);
    if (x && o.to) x.name = String(o.to).trim();
  }
  await makeFolders(make, told);
  for (const o of fo?.rename ?? []) {
    const f = findFolder(o.from);
    // Not synced keeps its name, as it does in the list; renamed while its project has no repo, it is an ordinary folder
    if (!f || !o.to || actsNotSynced(appState, f)) continue;
    const to = String(o.to).trim();
    if (to !== f.name) dropMark(f);
    f.name = to;
  }
  fileFolders(fo?.file ?? [], told);
  // written before the boards move, so a read of the library asked earlier and answered meanwhile is not drawn
  // over the names she just changed
  await saveLib();
  await moveBoards(fo?.move ?? [], told);
  for (const x of [...appState.projects, ...appState.folders]) x.open = true;
  await saveLib();
  await refreshBoards();
}
