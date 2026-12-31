import { type BuildRecord, checkFailed } from '../../shared/build.ts';
import { type ChatAction, type ChatMsg, startedBuilds } from '../../shared/chat.ts';
import type { Board } from '../../shared/model.ts';
import { NO_END_ASK } from '../../shared/noEnd.ts';
import { session } from '../core/state.ts';
import { changeBoard } from '../library/boardWrites.ts';
import type { Button } from '../myra/acts.ts';
import { ask } from '../myra/chat.ts';
import { addMsg, chatLog, focusMsg, pushMsg, redrawMsgs, showAdded } from '../myra/chatLog.ts';
import { needsClaude } from '../myra/localOffer.ts';
import { noEmoji } from '../myra/replyText.ts';
import type { RunOn } from '../myra/runOn.ts';
import { type SayAction, say } from '../myra/say.ts';
import { noteHeard, noteStatus, startJob } from '../myra/status.ts';
import { placeOf, rootOf } from '../repo/codeFolder.ts';
import { askCommit } from '../repo/gitActions.ts';
import { renderGitBar } from '../repo/gitbar.ts';
import { focusBlock, keptBuild, recordIn, recordOf, redrawBlock, undone } from './buildRecord.ts';
import { runningBuild } from './buildSlot.ts';
import { hostBusy, stillBuilding } from './buildWait.ts';
import { renderCode } from './code.ts';
import { renderPreview } from './preview.ts';
import { sendTries } from './triesAsk.ts';

// The buttons a build leaves: Undo this build, Explain the code and Commit under her line, Undo this build on the block
// of a build Fenmyr closed on, and Fix the errors on the block of one whose preview check failed. Each shows only while
// its prototype is open, and only for the board's newest build: Undo puts the whole folder back as it was before the
// build, so an older one would undo the builds after it too, Commit takes the whole folder, and the explanation and the
// preview are of the newest code.
type Prototype = Extract<Board, { kind: 'prototype' }>;

// A build being asked for on this board is already its newest: the one before it can't be undone while the host saves
// the folder. It becomes the board's own once the folder is saved, and the one before comes back if it never is.
const newestBuild = (b: Prototype) => {
  const r = runningBuild();
  return r?.board === b.id ? r.build : b.proto.build;
};

/** The code, the git bar and the preview catch up with the folder, when a prototype is open. */
export async function refreshPanes() {
  if (session.board?.kind !== 'prototype') return;
  await Promise.all([renderCode(session.board), renderGitBar(), renderPreview(session.board)]);
}

async function undo(b: Prototype, root: string, snapshot: string, build: string | undefined) {
  const done = await Fenmyr.protoUndo({ root, dir: b.proto.dir, snapshot });
  // a window reloaded while the build ran thinks it stopped
  if (done.kind === 'busy') return hostBusy('undo');
  if (build) await changeBoard(b.id, undone(build));
  await refreshPanes();
  return say('It’s back to how it was before that build ✦', 5000);
}

const openProto = (board: string) => {
  const b = session.board;
  return b?.id === board && b.kind === 'prototype' ? b : null;
};

type BuildUndo = Extract<ChatAction, { kind: 'buildUndo' }>;
const newestUndo = (board: string) =>
  chatLog()
    .flatMap(m => m.acts ?? [])
    .findLast((a): a is BuildUndo => a.kind === 'buildUndo' && a.board === board);

// A board from before builds were named goes by the newest Undo in its chat.
const isLatest = (b: Prototype, a: BuildUndo) => {
  const newest = newestBuild(b);
  return newest ? a.build === newest : newestUndo(a.board)?.snapshot === a.snapshot;
};

export function buildUndoButton(a: BuildUndo): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    root = b && rootOf(b);
  if (!b || !root || !isLatest(b, a)) return null;
  return {
    label: 'Undo this build',
    quiet: true,
    held: () => stillBuilding(b, 'undo'),
    run: () => undo(b, root, a.snapshot, a.build),
  };
}

// The newest build to have started or be running. A build that changed nothing once its parts were put back isn't the
// board's `proto.build`, which goes back to the one before, and it is this one's version that Keep the build's version brings.
const lastBuild = (b: Prototype) => {
  const r = runningBuild();
  return r?.board === b.id ? r.build : startedBuilds(b.chat ?? []).at(-1)?.build;
};

/** Keep the build's version on the block of a process build that put parts of its flow back because no changed card asked
 *  for them: the flow, controls and board as the build wrote them come back. Only for the newest build while it isn't
 *  undone, since the build's files are the folder's, and it goes once kept, which the record says. */
export function keepBuildButton(a: BuildRecord): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    root = b && rootOf(b),
    note = a.end?.kind === 'built' ? a.end.unasked : undefined;
  if (!b || !root || note?.kind !== 'back' || note.kept || a.undone || lastBuild(b) !== a.build) return null;
  return {
    label: 'Keep the build’s version',
    quiet: true,
    held: () => stillBuilding(b, 'keep the build’s version'),
    run: async () => {
      const done = await Fenmyr.protoKeepBuild({ root, dir: b.proto.dir, commit: note.commit });
      if (done.kind === 'busy') return hostBusy('keep the build’s version');
      await changeBoard(b.id, keptBuild(a.build));
      await refreshPanes();
      return say('I’ve kept the build’s version', 5000);
    },
  };
}

/** Try again on the block of a process build that didn't make some of the changes it was sent to put on the board: it asks
 *  her once more with just those, as the Put these on the board that began them did. Only for the newest build, which the
 *  folder still has, while it isn't undone. */
export function tryAgainButton(a: BuildRecord): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    missed = a.end?.kind === 'built' ? a.end.missed : undefined;
  if (!b || !rootOf(b) || !missed?.length || a.undone || lastBuild(b) !== a.build) return null;
  return { label: 'Try again', run: () => sendTries(b, missed) };
}

type Commit = Extract<ChatAction, { kind: 'commit' }>;
const newestCommit = (board: string) =>
  chatLog()
    .flatMap(m => m.acts ?? [])
    .findLast((a): a is Commit => a.kind === 'commit' && a.board === board);

// Not once Undo this build has put the build's files back: the message would be for changes that are gone. A Commit
// from before it named its build shows while it is the newest in the chat and the newest build has no block.
function commitShows(b: Prototype, a: Commit) {
  const newest = newestBuild(b);
  if (a.build) return a.build === newest && !recordOf(a.build)?.undone;
  return newestCommit(a.board) === a && !(newest && recordOf(newest));
}

export function commitButton(a: Commit): SayAction | null {
  const b = openProto(a.board);
  if (!b || !commitShows(b, a)) return null;
  return {
    label: 'Commit',
    cls: 'next',
    held: () => stillBuilding(b, 'commit'),
    run: () => askCommit(placeOf(b), a.message),
  };
}

/** Undo this build on the block of a build Fenmyr closed on, which has no line of hers to carry it. A click mustn't
 *  take the record with it, so it shows until the record says it's undone. */
export function stoppedUndo(a: BuildRecord): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    root = b && rootOf(b),
    start = a.start;
  if (!b || !root || !start || a.undone || newestBuild(b) !== a.build) return null;
  return {
    label: 'Undo this build',
    quiet: true,
    held: () => stillBuilding(b, 'undo'),
    run: () => undo(b, root, start.snapshot, a.build),
  };
}

// the buttons of a build that ask her to fix something, pressed, whose answer hasn't landed yet: a build and a button each
const fixing = new Set<string>();

/** A button on a build's block that asks her `words` as the person would, so a build it leads to waits its turn like any
 *  other. It shows only while the build is its prototype's newest and not undone, and goes while she answers, so one press
 *  is one request. */
function asksToFix(a: BuildRecord, label: string, words: string): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    key = `${a.build}\n${label}`;
  if (!b || a.undone || newestBuild(b) !== a.build || fixing.has(key)) return null;
  return {
    label,
    run: () => {
      fixing.add(key);
      // the button goes from under focus, so focus stays on its block
      focusBlock(a.build);
      return ask(words).finally(() => {
        fixing.delete(key);
        redrawBlock(a.build);
      });
    },
  };
}

/** Fix the errors on the block of a build whose preview check found errors. Its errors reach the build it asks for as the
 *  preview's errors when it starts. */
export function fixButton(a: BuildRecord): Omit<Button, 'after'> | null {
  const check = a.end?.kind === 'built' ? a.end.check : undefined;
  return check && checkFailed(check) ? asksToFix(a, 'Fix the errors', 'Fix the errors in the preview') : null;
}

/** Fix the flow on the block of a process build whose flow no case can finish. */
export function fixFlowButton(a: BuildRecord): Omit<Button, 'after'> | null {
  return a.end?.kind === 'built' && a.end.noEnd ? asksToFix(a, 'Fix the flow', NO_END_ASK) : null;
}

type Explain = Extract<ChatAction, { kind: 'explain' }>;

// the builds whose Explain the code was pressed in this window and whose answer hasn't landed yet
const explaining = new Set<string>();

// Her words before an explanation of code that changed while she read it: a newer build started, or the build was
// undone. Only the newest build offers the button, so either means the code is no longer what she describes.
function since(x: Board, build: string) {
  if (x.kind !== 'prototype') return '';
  if (recordIn(x, build)?.undone)
    return 'I read this before you undid that build, so it describes code that’s no longer there.';
  return x.proto.build === build ? '' : 'I read this before your latest build, so some of it may have changed.';
}

// A press is spent once her answer or her failure lands, from every line of hers that offers it for this build, so one
// cut off by a quit or a reload is offered again. Returns those lines.
function spendExplain(x: Board, build: string) {
  const offering = (x.chat ?? []).filter(m => m.acts?.some(a => a.kind === 'explain' && a.build === build));
  for (const m of offering) {
    const left = m.acts?.filter(a => a.kind !== 'explain' || a.build !== build) ?? [];
    if (left.length) m.acts = left;
    else delete m.acts;
  }
  return offering;
}

// Her answer lands in the prototype's own chat wherever the person is by then, and only the new line, and the lines
// whose button it spends, are drawn. The status line says she is reading until it has landed. A failure, often a
// passing one such as a timeout, carries the button again, so it can be tried once more while it is still the newest
// build's.
async function explain(b: Prototype, root: string, a: Explain, on?: RunOn) {
  explaining.add(a.build);
  const asked = addMsg('me', 'Explain the code');
  // the pressed button goes from under focus, so focus moves to the line the press added
  if (asked) focusMsg(asked);
  const job = startJob({ kind: 'explaining', board: b.id, name: b.name });
  const said = await Fenmyr.protoExplain({ root, dir: b.proto.dir, files: a.files }, on).then(
    t => ({ failed: false, text: noEmoji(t) }),
    (e: unknown) => ({
      failed: true,
      text: `I couldn’t read the code just now. ${e instanceof Error ? e.message : e}`,
    }),
  );
  const landed: { on: string | null } = { on: null };
  await changeBoard(b.id, x => {
    explaining.delete(a.build);
    landed.on = x.name;
    const spent = spendExplain(x, a.build),
      answer: ChatMsg = said.failed
        ? { who: 'myra', text: said.text, t: Date.now(), acts: [{ ...a }] }
        : { who: 'myra', text: [since(x, a.build), said.text].filter(Boolean).join('\n\n'), t: Date.now() };
    pushMsg(x, answer);
    if (x === session.board) {
      redrawMsgs(spent);
      showAdded([answer]);
    }
    return true;
  }).finally(() => {
    explaining.delete(a.build);
    job.end();
  });
  if (landed.on === null) return;
  // the open board shows her answer, which a screen reader hears of; another board says so on the status line
  const words = said.failed ? `Couldn’t explain ${landed.on}’s code` : `${landed.on}’s code is explained`;
  (session.board?.id === b.id ? noteHeard : noteStatus)(words);
}

/** Explain the code under her line, for the newest build while it isn't undone. It goes while she reads, so one press
 *  is one run. It only reads, so it runs during a build or while one waits. */
export function explainButton(a: Explain, on?: RunOn): Omit<Button, 'after'> | null {
  const b = openProto(a.board),
    root = b && rootOf(b);
  if (!b || !root || explaining.has(a.build) || newestBuild(b) !== a.build || recordOf(a.build)?.undone) return null;
  return {
    label: 'Explain the code',
    quiet: true,
    held: () => needsClaude('protoExplain', model => explainButton(a, model)?.run(), on),
    run: () => explain(b, root, a, on),
  };
}
