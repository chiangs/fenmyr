import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type BuildEvent, STOPPED_BY_YOU } from '../shared/build.ts';
import { windowOf } from '../shared/contextFit.ts';
import { readBoardGuides } from '../shared/guides.ts';
import { HostError } from '../shared/hostError.ts';
import { DEFAULT_PROVIDER } from '../shared/models.ts';
import type { Ops } from '../shared/ops.ts';
import { BOARD_HOME, PROTO_DIR, PROTOTYPES, splitBuildReply } from '../shared/repos.ts';
import { fitBuild } from './buildFit.ts';
import { buildPrototype } from './buildPrompt.ts';
import { claudeCode, quitting } from './claudeCode.ts';
import type { CodeAgent } from './codeAgent.ts';
import { status } from './git.ts';
import { realFolder } from './inside.ts';
import { listModels, parseChoice, refuseLocal } from './models.ts';
import { flowIsBlank, PROCESS_FILES, writeBoard } from './processFiles.ts';
import { buildProcess } from './processPrompt.ts';
import { missedTries, readAsked } from './processTries.ts';
import { putBackUnasked } from './processUnasked.ts';
import { cannotFinish, misreadIn } from './processWires.ts';
import { installed } from './prototypes.ts';
import { ensureUiFiles } from './protoUi.ts';
import { filesSince, putBackExcept, snapshot } from './snapshots.ts';
import { isRecord, strings, text, type Untrusted } from './util.ts';

// A stray huge file must not be read whole. This is only the edge of what is read: fitBuild makes the real cut, by what
// the model's window has room for.
const MAX_SHARED = 2_000_000;
const shared = (repo: string, name: string) => {
  try {
    const fd = fs.openSync(path.join(repo, name), 'r');
    try {
      const size = Math.min(fs.fstatSync(fd).size, MAX_SHARED),
        buf = Buffer.alloc(size);
      return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, size, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
};

// the cards and pictures a window sent, each parsed where it enters: a damaged one drops alone, so one odd entry doesn't
// cost the build the others
const cardsOf = (x: unknown) =>
  (Array.isArray(x) ? x : []).flatMap(c =>
    isRecord(c) && typeof c.id === 'string' && typeof c.text === 'string' ? [{ id: c.id, text: c.text }] : [],
  );
const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,(.+)$/;
const picturesOf = (x: unknown) =>
  (Array.isArray(x) ? x : []).flatMap(p =>
    isRecord(p) &&
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.data === 'string' &&
    DATA_URL.test(p.data)
      ? [{ id: p.id, name: p.name, data: p.data }]
      : [],
  );

// changed paths outside the prototype's folder, so a change Myra made there can't go unnoticed
// fenmyr/ is left out: it holds the project's boards, written as they save, never the builder's work
const outside = async (repo: string, dir: string) => {
  const s = await status(repo),
    ours = (p: string) => p.startsWith(`${dir}/`) || p.startsWith(`${BOARD_HOME.top}/`);
  return s.kind === 'repo' ? s.changed.map(c => c.path).filter(p => !ours(p)) : [];
};

// the repos with a build running, by their real folder: two builds in one folder would write over each other, and a
// symlink to it is the same folder
const busy = new Set<string>();
const keyOf = realFolder;
// the way to stop each running build, by the id startBuild answered
const stops = new Map<string, AbortController>();

/** Kills the Claude Code of the running build with this id. False when none is running. The build ends as a failure
 *  that says the person stopped it, with the files it changed, so its Undo works. */
export function stopBuild(id: string): boolean {
  const stop = stops.get(id);
  stop?.abort();
  return stop !== undefined;
}

type Lock<K extends keyof Ops> = {
  // the argument that names the folder the op writes in
  root: keyof Ops[K]['args'] & string;
  // true exactly when the op's result has a busy answer, which the window then shows; the rest fail the call
  answersBusy: [Extract<Ops[K]['result'], { kind: 'busy' }>] extends [never] ? false : true;
};

/** Every op that changes files in a repo, which the dispatcher refuses while a build writes in that repo: Undo this
 *  build, a commit, a pull or taking GitHub's version would put back, take or change files under it, a rename would
 *  move them, and a new prototype or an install would write beside them. The window guards them too, but
 *  a window reloaded mid-build doesn't know of the build. Not here, because they leave the files and the build's
 *  snapshot alone: reads, gitFetch and gitPush (refs only), gitSetIdentity and ghRepoCreate (the repo's config), and
 *  gitKeepMine, whose branch switch moves HEAD and no file, and which the person may use mid-build (tests/sync.ts). */
const BUILD_LOCKS = {
  gitInit: { root: 'path', answersBusy: false },
  ghRepoUse: { root: 'path', answersBusy: false },
  gitPull: { root: 'root', answersBusy: true },
  gitTakeTheirs: { root: 'root', answersBusy: true },
  gitCommit: { root: 'root', answersBusy: true },
  protoCreate: { root: 'root', answersBusy: false },
  // only the repo it writes in: the one it copies from is read
  protoCopy: { root: 'toRoot', answersBusy: false },
  protoRemove: { root: 'root', answersBusy: true },
  projectTrash: { root: 'root', answersBusy: true },
  protoRename: { root: 'root', answersBusy: false },
  protoRestore: { root: 'root', answersBusy: false },
  protoUndo: { root: 'root', answersBusy: true },
  protoKeepBuild: { root: 'root', answersBusy: true },
  protoInstall: { root: 'root', answersBusy: false },
  protoWriteTweaks: { root: 'root', answersBusy: false },
  protoWriteReadBack: { root: 'root', answersBusy: true },
  protoWriteOwnCases: { root: 'root', answersBusy: true },
  protoKitUpdate: { root: 'root', answersBusy: false },
} satisfies { [K in keyof Ops]?: Lock<K> };

const locks: Partial<Record<keyof Ops, { root: string; answersBusy: boolean }>> = BUILD_LOCKS;

/** Runs the op's handler through `run`, unless a build is writing in the repo the op writes in: then a busy answer for
 *  an op that has one, and an error for the rest. */
export function unlessBuilding(op: keyof Ops, args: Record<string, unknown>, run: () => unknown) {
  const lock = locks[op];
  if (!lock || !busy.has(keyOf(text(args[lock.root])))) return run();
  if (lock.answersBusy) return Promise.resolve({ kind: 'busy' } as const);
  throw new Error('A build is changing files in this folder. Try again when it ends.');
}

// Starts a build and answers at once with its id; its start, each file edited, and how it ended arrive as protoBuild
// events. Busy, with no events, while another build runs in the repo.
export function startBuild(
  a: Untrusted<Ops['protoBuild']['args']>,
  send: (e: BuildEvent) => void,
  agent: CodeAgent = claudeCode,
) {
  const id = randomUUID(),
    root = text(a.root),
    dir = text(a.dir),
    named = { build: text(a.build), board: text(a.board) };
  if (!PROTO_DIR.test(dir) || !path.isAbsolute(root))
    throw new HostError('bad-args', "That isn't a prototype's folder.");
  refuseLocal(a.myraModel, 'protoBuild');
  // the changes a process build puts on the board, refused before anything starts when they can't be read
  const asked = a.kind === 'process' ? readAsked(a.tries) : null;
  const key = keyOf(root);
  if (busy.has(key)) return { kind: 'busy' } as const;
  busy.add(key);
  const stop = new AbortController();
  stops.set(id, stop);
  // The repo is free before the last event goes, so a build asked for as this one ends can start. A build Fenmyr quits
  // during sends no end, which would say it changed nothing, so its record reads stopped next time, with Undo this build.
  const end = (e: Extract<BuildEvent, { type: 'done' | 'error' }>) => {
    busy.delete(key);
    stops.delete(id);
    if (!quitting()) send(e);
  };
  // Set once the folder is saved, so the end can count what changed since. A build Fenmyr quits during isn't counted:
  // counting stages through a temporary index, and the app would exit before the index is removed.
  let saved: { repo: string; snapshot: string } | null = null;
  const changed = () =>
    saved && !quitting() ? filesSince(saved.repo, dir, saved.snapshot).catch(() => []) : Promise.resolve([]);
  const run = async () => {
    const s = await status(root);
    if (s.kind !== 'repo') throw new Error("This prototype's repo isn't there any more.");
    // a process is always React, and writes a flow in place of a look
    const isProcess = a.kind === 'process',
      stack = a.stack === 'html' && !isProcess ? 'html' : 'react';
    // before the snapshot, so a prototype older than the slider gains its files without them showing as this build's
    // change, and Undo this build leaves them
    if (stack === 'react') ensureUiFiles(path.join(s.root, dir));
    const snap = await snapshot(s.root, dir);
    // after the snapshot, which writes prototypes/.gitattributes where the repo lacks it: that isn't this build's change
    const before = new Set(await outside(s.root, dir));
    saved = { repo: s.root, snapshot: snap };
    // the window decides how much of the board the builder is sent, and the start says what that was
    const model = await parseChoice(a.myraModel, 'protoBuild');
    const protos = path.join(s.root, PROTOTYPES);
    const fit = fitBuild(
      {
        request: text(a.request),
        purpose: text(a.purpose),
        device: text(a.device),
        errors: text(a.errors),
        design: shared(protos, 'design.md'),
        myra: shared(protos, 'myra.md'),
        guides: readBoardGuides(a.guides),
        vibe: a.vibe === true && !isProcess,
        cards: cardsOf(a.cards),
        pictures: picturesOf(a.pictures),
        unseen: strings(a.unseen),
        tooBig: strings(a.tooBig),
        over: strings(a.over),
      },
      windowOf(await listModels(DEFAULT_PROVIDER), model),
    );
    send({ id, type: 'start', snapshot: snap, use: fit.use });
    // a stop that came during the save or the fitting ends the build here, before its pictures are written
    stop.signal.throwIfAborted();
    // the cards' pictures, saved where only this build reads them
    const shots = path.join(os.tmpdir(), `fenmyr-build-${id}`);
    const pictures = fit.pictures.flatMap((p, i) => {
      const m = p.data.match(DATA_URL);
      if (!m?.[2]) return [];
      fs.mkdirSync(shots, { recursive: true });
      const f = path.join(shots, `${i + 1}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
      fs.writeFileSync(f, Buffer.from(m[2], 'base64'));
      return [`${f} (${p.name.slice(0, 80) || 'a picture'})`];
    });
    const told = {
      request: fit.request,
      purpose: fit.purpose,
      device: fit.device,
      cards: fit.cards,
      left: fit.use.left.length,
      errors: fit.errors,
      design: fit.design,
      myra: fit.myra,
      boardDesign: fit.boardDesign,
      boardRules: fit.boardRules,
      ignoreRepo: fit.ignoreRepo,
      pictures: pictures.join('\n'),
    };
    // a process build is sent the board as a file it never changes, after the snapshot so Undo this build puts it back
    if (isProcess) writeBoard(path.join(s.root, dir), fit.cards);
    const prompt = isProcess
      ? buildProcess(told)
      : buildPrototype({ ...told, stack, vibe: fit.vibe, packages: installed(s.root).join(', ') });
    const said = await agent(
      {
        cwd: path.join(s.root, dir),
        prompt,
        readable: pictures.length ? [shots] : [],
        access: isProcess ? 'process' : 'edit',
        model,
        signal: stop.signal,
      },
      file => send({ id, type: 'edit', file }),
    ).finally(() => fs.rmSync(shots, { recursive: true, force: true }));
    // Claude Code can finish in the moment before the kill lands. The person was told it stopped, so it did.
    stop.signal.throwIfAborted();
    // a process build changes its flow and nothing else, whatever the builder did: the rest goes back as it was
    // and the board it was sent stays as it was sent, whatever the builder wrote there
    if (isProcess) writeBoard(path.join(s.root, dir), fit.cards);
    const putBack = isProcess ? await putBackExcept(s.root, dir, snap, PROCESS_FILES) : [];
    // a process build that leaves its flow blank wrote no process: it fails, with its changes kept so Undo this build works
    if (isProcess && flowIsBlank(path.join(s.root, dir)))
      throw new Error(
        'The build wrote no process: src/flow.json is still blank. Try again, or select the cards to build from.',
      );
    // and what it changed in its flow that no changed card asked for goes back too, the build's own version kept aside
    const unasked = isProcess ? await putBackUnasked(s.root, dir, snap, fit.request) : null;
    // and the flow it is left with is checked against the changes it was sent to put on the board
    const missed = asked ? await missedTries(s.root, dir, snap, asked) : [];
    // and the board's wires, by their kind and dash, against how it built them
    const misread = isProcess ? misreadIn(s.root, dir) : [];
    // and whether any case can finish at all
    const noEnd = isProcess && cannotFinish(s.root, dir);
    const files = await changed(),
      strays = (await outside(s.root, dir)).filter(p => !before.has(p));
    const { text: reply, sources, next } = splitBuildReply(said);
    end({
      id,
      ...named,
      type: 'done',
      text: reply,
      snapshot: snap,
      files,
      outside: strays,
      putBack,
      ...(unasked ? { unasked } : {}),
      ...(missed.length ? { missed } : {}),
      ...(misread.length ? { misread } : {}),
      ...(noEnd ? { noEnd } : {}),
      sources,
      next,
    });
  };
  run().catch(async e => {
    const snapshot = saved?.snapshot ?? null;
    const why = stop.signal.aborted ? STOPPED_BY_YOU : e instanceof Error ? e.message : String(e);
    end({ id, ...named, type: 'error', text: why, snapshot, files: await changed() });
  });
  return { kind: 'started', id } as const;
}
