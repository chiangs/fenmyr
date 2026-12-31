import { type BuildEvent, readBuildEvent, wasStopped } from '../../shared/build.ts';
import type { SketchGuess } from '../../shared/chat.ts';
import { guidesOf } from '../../shared/guides.ts';
import type { Board } from '../../shared/model.ts';
import type { TriedChange } from '../../shared/triedChanges.ts';
import { vibeRequest } from '../../shared/vibe.ts';
import { codeOf, messageOf, uid } from '../core/base.ts';
import { appState, session } from '../core/state.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { needsClaude } from '../myra/localOffer.ts';
import { react } from '../myra/react.ts';
import type { RunOn } from '../myra/runOn.ts';
import { askToName } from '../myra/sketchAsk.ts';
import { noteHeard, noteStatus, startJob } from '../myra/status.ts';
import { addStoppable } from '../myra/stop.ts';
import { placeOf, rootOf } from '../repo/codeFolder.ts';
import { repoChanged } from '../repo/gitbar.ts';
import { beforeBuild } from '../repo/sync.ts';
import { buildBriefs } from './brief.ts';
import { refreshPanes } from './buildButtons.ts';
import { checkComing, checkNewest } from './buildCheck.ts';
import { asked, ended, endedLost, newestErrors, redrawBlock, redrawNewest, started } from './buildRecord.ts';
import {
  building,
  cancel,
  catchUp,
  caughtUp,
  claimSlot,
  dequeue,
  enqueue,
  firstWaiting,
  freeSlot,
  type Running,
  runningBuild,
  type Waiting,
  waitsTurn,
} from './buildSlot.ts';
import { offerGuides } from './guideOffer.ts';
import { offerLook } from './keepLook.ts';
import { picturesOf } from './pictures.ts';
import { previewErrors } from './preview.ts';
import { sketchesSent } from './sketchSend.ts';

// Myra's "build": a request waits its turn behind any build running or waiting, then the host writes the code with
// Claude Code while the build's block in its prototype's chat grows a line per file, then the block says how it went,
// her explanation follows, and the code, the preview and the git bar catch up.
type End = Extract<BuildEvent, { type: 'done' | 'error' }>;

// `cards`: the selection the request was sent with, or all of them when it was empty; null reads the selection now;
// `brought`: the cards a new prototype brought, and none when it brought none. `synced`: the repo was checked against
// GitHub just now (beforeBuild), so this is the go-ahead. `vibe`: a vibe build, which keeps the board's rules and sets
// its design aside and is sent Myra's reading with the request, which stays the short one everywhere else. The request
// waits its turn, so what its build needs from the board is read now. `tries`: the changes tried on a process that this
// build puts on the board, which its flow is checked against. `on`: the model an offer named, for this build alone.
export async function startBuild(
  request: string,
  cards: readonly string[] | { brought: readonly string[] } | null,
  opts: {
    synced?: boolean;
    vibe?: { reading: string };
    tries?: readonly TriedChange[];
    guessed?: readonly SketchGuess[];
    on?: RunOn;
  } = {},
): Promise<void> {
  const b = session.board;
  const root = b ? rootOf(b) : null;
  if (b?.kind !== 'prototype' || !root) return;
  const { vibe, tries, guessed, on } = opts;
  // from the cards selected now, whatever is selected when it is pressed
  const from = cards ?? [...session.sel],
    again = (model: RunOn) => startBuild(request, from, { ...opts, on: model });
  if (needsClaude('protoBuild', again, on)) return;
  // pulling under a build that runs or waits would change its files
  if (!opts.synced && !building()) {
    return beforeBuild(placeOf(b), { request, vibe, on }, () => startBuild(request, cards, { ...opts, synced: true }));
  }
  // the board's own rules and design go as guides, so the builder isn't given them again among the cards
  const sel = new Set(cards === null ? session.sel : 'brought' in cards ? cards.brought : cards),
    { items, briefs, skipped, skippedDocs } = buildBriefs(b, sel, cards !== null && 'brought' in cards);
  const { dir, stack, kind, purpose = '', device = '' } = b.proto,
    build = uid();
  const w: Waiting = {
    build,
    board: b.id,
    root,
    request,
    cards: items.length,
    skipped,
    skippedDocs,
    vibe,
    args: {
      root,
      dir,
      stack,
      ...(kind ? { kind } : {}),
      request: vibe ? vibeRequest(request, vibe.reading) : request,
      purpose,
      device,
      cards: briefs,
      guides: guidesOf(b.cards),
      vibe: vibe !== undefined,
      // only a process is checked against what was tried, and only when it was asked to put some on the board
      ...(kind === 'process' && tries?.length ? { tries: [...tries] } : {}),
      build,
      board: b.id,
    },
    pictures: picturesOf(items),
    on,
    again,
    waited: waitsTurn(),
    // Stop ends it from now, whether it waits or runs, until it has ended whichever way
    off: addStoppable({ board: b.id, stop: () => stopBuild(build) }),
  };
  if (w.waited) noteHeard(waitsWords(b.name));
  enqueue(w);
  // after the block, so her line comes below it
  void changeBoard(b.id, asked(w)).then(() => askToName(sketchesSent(items, b.cards), 'build', guessed));
  void pump();
}

async function keptErrors(board: string) {
  let errors = '';
  await changeBoard(board, b => {
    errors = newestErrors(b);
    return false;
  });
  return errors;
}

// What Stop does to one build. A waiting one is cancelled, as its Cancel button does. The running one is killed by the
// host, which ends it as a failure that says the person stopped it, so its block keeps its files and its Undo. Until
// the host has answered with its id there is nothing to name, so the kill follows the answer.
function stopBuild(build: string) {
  if (cancel(build)) return redrawBlock(build);
  const r = runningBuild();
  if (r?.build !== build) return;
  r.stopped = true;
  if (r.id) stopOnHost(r.id);
}

const stopOnHost = (id: string) =>
  // ignores on purpose: the host logs a call that fails
  void Fenmyr.protoBuildStop(id).catch(() => {});

// what a screen reader hears as a request waits its turn, the block showing it as waiting
const waitsWords = (name: string) => `${name}’s build waits its turn`;

// the board as it is now, or null once it has been deleted
const boardNow = (id: string) =>
  session.board?.id === id ? session.board : (appState.boardList.find(x => x.id === id) ?? null);

// The oldest waiting request whose board is still there, with the board's name as it is now. One whose board has gone
// has nothing to build for, and its build would leave files in the repo the other prototypes share.
function nextWaiting() {
  for (let w = dequeue(); w; w = dequeue()) {
    const b = boardNow(w.board);
    if (b) return { w, name: b.name };
    w.off();
  }
  return null;
}

// One build at a time across the app: the oldest waiting request starts once none runs and the open board's preview
// has caught up with the last one, whichever board is open.
async function pump() {
  await caughtUp();
  if (runningBuild()) return;
  const next = nextWaiting();
  if (!next) return;
  const { w, name } = next;
  // A note that the build before ended keeps the line over a build that starts by itself, whose line follows once the
  // note has had its time, but not over one just asked for, which is the news now.
  if (!w.waited) noteStatus('');
  const r = claimSlot({
    build: w.build,
    board: w.board,
    name,
    root: w.root,
    request: w.request,
    cards: w.cards,
    asked: Date.now(),
    id: null,
    start: null,
    was: undefined,
    files: [],
    job: startJob({ kind: 'building', board: w.board, name, file: null }),
    off: w.off,
    stopped: false,
  });
  if (w.waited) noteHeard(`${name}’s build has started`);
  try {
    redrawNewest(r);
    // The preview belongs to the open board. A board that is closed has only the errors its newest build's check kept.
    const errors = session.board?.id === w.board ? previewErrors() : await keptErrors(w.board);
    const started = await Fenmyr.protoBuild(
      {
        ...w.args,
        errors,
        ...(await w.pictures),
      },
      w.on,
    );
    if (started.kind === 'started') {
      r.id = started.id;
      if (r.stopped) stopOnHost(r.id);
      return;
    }
    // The host is still writing a build this window didn't start, as one left by an earlier window would be, so this
    // waits again, first in line, until that build's end is heard. Unless it was stopped meanwhile: it never started,
    // so it reads not started, and the next in line gets its turn.
    freeSlot(r);
    r.job.end();
    if (!r.stopped) {
      enqueue({ ...w, waited: true }, true);
      noteHeard(waitsWords(name));
    }
    redrawNewest(r);
    if (r.stopped) void pump();
  } catch (e) {
    if (codeOf(e) !== 'not-local') return turnedAway(r, messageOf(e));
    // a local model was picked while this waited: it isn't sent to Claude unasked, so she offers to
    turnedAway(r, 'You picked another model while that build waited, so I haven’t started it.', () => {
      if (session.board?.id === w.board) needsClaude('protoBuild', w.again, w.on);
    });
  }
}

// A request the host failed on before it answered: its block reads "Couldn't start", and her line is `said` as it
// stands.
const turnedAway = (r: Running, said: string, then?: () => void) =>
  land(r, { id: '', build: r.build, board: r.board, type: 'error', text: said, snapshot: null, files: [] }, said, then);

// How it ended lands in the build's own prototype whichever board is open, and the status line says it's building
// until then.
function land(r: Running, e: End, said?: string, then?: () => void) {
  // nothing is left to stop, and Stop mustn't claim to
  r.off();
  // wrote: its end reached its board, so she can react to how it went, unless the person stopped it
  const done = (wrote: boolean) => {
    // it wrote files whichever board is in view, so that project's bar and mark follow
    void repoChanged(r.root);
    freeSlot(r);
    r.job.end();
    if (wrote && !wasStopped(e)) react(e.type === 'done' ? 'buildDone' : 'buildFailed');
    // Two offers in one breath crowd each other, so the look waits for the next vibe build when the guides were offered now.
    if (wrote && e.type === 'done' && session.board?.id === r.board && !offerGuides()) offerLook(false);
    if (wrote) then?.();
  };
  landOn(r.board, r.name, e, done, b => {
    // the block is drawn from its record from here on
    freeSlot(r);
    return ended(r, e, Date.now(), said)(b);
  });
}

// Another board only hears how it ended, on the status line, by the board's name as it is then. name: the board's
// name for a failure to write it. The next build waits until the open board's preview shows this one's code and has
// been checked, so it is sent all the errors that code logged and not the code's before.
function landOn(board: string, name: string, e: End, done: (wrote: boolean) => void, change: (b: Board) => boolean) {
  // the board's name as it lands, which stays null when the board was deleted
  let landed: string | null = null;
  catchUp(
    changeBoard(board, b => {
      // a build that changed files is the newest, so it is checked as soon as the preview catches up
      if (b === session.board && e.type === 'done' && e.files.length) checkComing(e.build);
      if (!change(b)) return false;
      landed = b.name;
      // the request next in line now waits for this build's check rather than for a build
      const next = firstWaiting();
      if (next) redrawBlock(next);
      return true;
    }).then(
      () => {
        done(landed !== null);
        const open = session.board?.id === board,
          words = e.type === 'done' ? `${landed} is built` : `${landed}’s build stopped`;
        // the open board shows no note, since its block says how it went, but a screen reader hears it
        if (landed !== null) (open ? noteHeard : noteStatus)(words);
        // even when the panes fail to catch up, so the block doesn't go on saying it is being checked
        // biome-ignore lint/nursery/noMisusedPromises: finally waits for the promise its callback returns
        return open ? refreshPanes().finally(checkNewest) : undefined;
      },
      (err: unknown) => {
        done(false);
        console.error('A build’s result could not be written to its board', err);
        noteStatus(`Couldn’t save ${landed ?? name}’s build to its chat`);
        if (session.board?.id === board) void checkNewest();
      },
    ),
  );
  void pump();
}

// The host's protoBuild events, for the build that's running: its start, each file as Claude Code writes it, which
// grows its block where its board is open without writing the board, and how it ended. Of a build this window didn't
// start only the end is heard, on the record its board keeps.
export function buildEvent(data: unknown) {
  const e = readBuildEvent(data),
    r = runningBuild();
  if (!e) return;
  if (e.id !== r?.id) {
    if (e.type !== 'done' && e.type !== 'error') return;
    // the host has let go of the repo, so a request it turned away can start, once this end has landed
    if (e.build && e.build !== r?.build) return landOn(e.board, 'a prototype', e, () => {}, endedLost(e));
    return void pump();
  }
  if (e.type === 'start') {
    r.start = { at: Date.now(), snapshot: e.snapshot, ...(e.use ? { use: e.use } : {}) };
    return void changeBoard(r.board, b => {
      // the status line names the board as it is called now, renamed while closed or not
      r.name = b.name;
      r.job.show({ kind: 'building', board: r.board, name: b.name, file: null });
      return started(r)(b);
    });
  }
  if (e.type === 'edit') {
    if (!r.files.includes(e.file)) r.files.push(e.file);
    r.job.show({ kind: 'building', board: r.board, name: r.name, file: e.file.split('/').at(-1) ?? null });
    return redrawBlock(r.build);
  }
  land(r, e);
}
