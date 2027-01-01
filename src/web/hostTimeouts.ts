import { LOCAL_FIGURES } from '../shared/localFigures.ts';
import type { Ops } from '../shared/ops.ts';

// How long the page waits for the host's answer to each op, counted from the moment the message goes out, before the call
// fails with a `timeout` HostError (hostCall.ts). A message the host's sender check drops is never answered, and neither
// is one whose handler hangs, so without a limit its caller waits for ever.
// Every op is listed and none has a default: `tsc` fails on an op with no line here. A number is milliseconds. 'none' is
// only for an op that waits on a person, which no limit can judge.
// Where the host has a limit of its own, the page's is longer, so the host's error, which says more, arrives first.
const secs = (n: number) => n * 1000;

// What the host spends before it gives up on a program, from the limits it passes (src/host).
const GIT = 30; // git.ts runGit: one git call
const STATUS = 2 * GIT; // git.status: the repo's root, then four reads side by side
const REMOTE = 120; // git.ts: a push or a pull
const FETCH = 60; // git.ts: a fetch
const GH = 30; // gh.ts: one gh call, such as the sign-in it reads for an account
const LS_REMOTE = 60; // ghUse.ts remoteHead: what GitHub's copy holds
const LOOK = GH + LS_REMOTE; // gh.ts lookFor: whether the account has the repo, and whether it is empty
const CLONE = 600; // gh.ts cloneRepo and gitClone.ts cloneWithGit: a repo with many pictures, on a slow line
const INCOMING = 27 * GIT; // repoRead.ts incoming: ten git calls, every board read in one, and a few more after a link
const ASIDE = 3 * GIT; // repoRead.ts boardsAside: the boards set aside around git, then put back
const UPDATE_FETCH = 40; // update.ts: the fetch that looks for a newer version
const FIND_CLAUDE = 12; // claudePath.ts: two tries through the person's shell, 6 s each

// On top of the host's own limits: a program that was told to stop gets 5 s before it is killed (util.ts), every call in
// a chain may spend that again, and a busy host answers late.
const MARGIN = 60;
const after = (hostSeconds: number) => secs(hostSeconds + MARGIN);
const claude = (runSeconds: number) => after(FIND_CLAUDE + runSeconds);

// A rewrite on a local model: two tries, each with a load, a first word and the longest answer on the slowest computer.
const { seconds: TRY, answer: MOST_TOKENS } = LOCAL_FIGURES.jobs.rewrite;
const LOCAL_REWRITE = 2 * (TRY.load + TRY.first + TRY.done + MOST_TOKENS / LOCAL_FIGURES.slowest);

// The files and folders of the app's own data: a read, a write, a reply built in memory.
const LOCAL = secs(15);
// A whole board or template, which may hold pictures as data and is read or written in one piece, and the library's
// list, which reads every board the first time.
const BOARD = secs(60);
// A folder of notes walked in the host (src/host/vault.ts, up to 30,000 notes, maybe on a network drive); the vault
// search stops itself after 2.5 s and the tasks after 8 s.
const VAULT = secs(30);
// The system's own opener, which the host waits for.
const OPENER = secs(30);
// A download has no total limit on the host, only 60 s without a byte (net.ts), so a slow link can take long.
const TRANSFER = secs(2 * 60 * 60);

export const TIMEOUTS: Record<keyof Ops, number | 'none'> = {
  // boards and templates
  list: BOARD,
  load: BOARD,
  save: BOARD,
  remove: LOCAL,
  templates: BOARD,
  saveTemplate: BOARD,
  removeTemplate: LOCAL,
  folders: LOCAL,
  saveFolders: LOCAL,
  keptAside: LOCAL,
  mediaBegin: LOCAL,
  mediaChunk: LOCAL, // one 3 MB piece of a video, so a long video is many calls
  mediaEnd: LOCAL,
  mediaKeep: LOCAL,
  mediaSweep: BOARD, // reads every board and template
  pictureGone: LOCAL,
  commitNotes: after(GIT), // reads the repo's boards, then one git call

  // a save dialog the person fills in, and a zip they pick or save: the host answers when they have
  export: 'none',
  saveFile: 'none',
  docPDF: 'none',
  zipExport: 'none',
  zipImport: 'none', // a dropped zip opens no dialog, but copies the videos out of it, which can take minutes

  // folders the person picks in a dialog
  repoPick: 'none',
  vaultPick: 'none',

  // notes
  vaults: LOCAL,
  vaultAdd: LOCAL,
  vaultUpdate: LOCAL,
  vaultRemove: LOCAL,
  vaultScan: VAULT,
  vaultSearch: VAULT,
  vaultTasks: VAULT,
  vaultNotes: VAULT,
  vaultNote: VAULT,

  // Claude Code: its own run limit in claude.ts, and in claudeCode.ts for the two that read or write code
  ask: claude(300),
  rewrite: Math.max(claude(180), after(LOCAL_REWRITE)),
  higgsQuote: claude(180),
  higgsMake: claude(1200),
  drawFill: claude(600),
  connections: claude(60),
  protoExplain: after(GIT + FIND_CLAUDE + 15 * 60),
  // answers at once with the build's id; how the build goes arrives as events, which are no call
  protoBuild: LOCAL,
  protoBuildStop: LOCAL,
  askStop: LOCAL,

  // Myra's own settings and what she keeps
  usage: LOCAL,
  resetUsage: LOCAL,
  models: LOCAL, // a local server's list is waited for 1.5 s (localFigures.ts)
  localServer: LOCAL,
  localServerSet: LOCAL,
  speechStatus: LOCAL,
  transcribe: after(300),

  // git and gh: the longest chain of the host's own limits, which is what the host's error then arrives within
  gitStatus: after(STATUS),
  gitInit: after(STATUS + GIT + STATUS),
  gitSetIdentity: after(STATUS + 2 * GIT + STATUS),
  gitSetup: after(GIT),
  gitSetGlobalIdentity: after(3 * GIT), // two writes, then the check that reads them back
  gitFetch: after(GH + STATUS + FETCH + STATUS),
  // fetched, looked at for boards not read in, then merged or rebased with the boards aside
  gitPull: after(GH + STATUS + FETCH + STATUS + INCOMING + ASIDE + STATUS + REMOTE + 2 * GIT),
  gitKeepMine: after(GH + STATUS + GIT + REMOTE + STATUS),
  gitTakeTheirs: after(INCOMING + ASIDE + STATUS + 2 * GIT + STATUS),
  repoIncoming: after(INCOMING),
  repoHolds: after(13 * GIT), // repoAgain.ts heldIn: GitHub's branch and where they met, then three calls for each side
  repoReadIn: after(GIT),
  gitCommit: after(3 * GIT + INCOMING + STATUS + 2 * GIT + STATUS),
  gitPush: after(GH + STATUS + REMOTE + STATUS + INCOMING + 7 * GIT), // what was pushed is recorded as read
  ghStatus: after(2 * GH), // the sign-ins, then gh's version when it lists none
  ghLogin: after(20), // the sign-in itself ends with an event; this answers once gh has shown its code, in 20 s
  ghLoginCancel: LOCAL,
  ghSetupGit: after(GH),
  // the sign-in and gh's try; then GitHub looked at, the REST try, three more looks and five seconds between; then origin
  ghRepoCreate: after(GH + 60 + LOOK + 60 + 3 * LOOK + 5 + 2 * GIT),
  ghRepoVisibility: after(GH + GH),
  ghRepoList: after(GH + GH), // the account's sign-in, then GitHub's list
  ghRepoClone: after(GH + CLONE + GIT), // the sign-in, the clone, then origin set to https
  gitClone: after(GIT + CLONE), // git's settings for ssh, then the clone
  // the sign-in, what git says, what GitHub's copy holds, then fetched aside like a clone, looked at, joined, and origin set
  ghRepoUse: after(GH + STATUS + LS_REMOTE + CLONE + 10 * GIT), // the sign-in, the clone, origin set to https, then what git says
  repoSuggest: LOCAL, // a few folders read on this computer
  packageManager: LOCAL,

  // a prototype's folder in its repo: each starts with the git call that finds the repo
  protoCreate: after(GIT),
  protoCopy: after(GIT),
  protoRemove: after(GIT), // no git, but a big folder can take the trash a while
  projectTrash: after(2 * GIT), // the repo's boards, or the whole folder, then the boards here: two trips to the trash
  protoExists: after(GIT),
  protoFind: after(GIT),
  protoRename: after(2 * GIT),
  protoRestore: after(2 * GIT),
  protoFiles: after(GIT),
  protoRead: after(GIT),
  protoAtCommit: after(3 * GIT), // the repo, the file list, and the first file, where a hang ends it
  protoLastChange: after(2 * GIT),
  protoUndo: after(6 * GIT), // the repo, the snapshot's files, two to save the folder, its files, the restore
  protoKeepBuild: after(3 * GIT), // the repo, the snapshot's files, the restore
  protoModule: after(GIT),
  protoInstall: after(GIT + 300), // npm install
  protoWriteTweaks: after(GIT),
  protoReadBack: after(GIT),
  protoWriteReadBack: after(GIT),
  protoOwnCases: after(GIT),
  protoWriteOwnCases: after(GIT),
  protoKitState: after(2 * GIT), // the repo, then what git says of it
  protoKitUpdate: after(2 * GIT), // the same, then the kit's files written
  previewOpen: OPENER,
  previewPage: LOCAL,
  captureArea: secs(30), // a window nobody can see may never paint the frame it is asked for

  // the web, and the app's own updates
  linkPreview: after(10),
  fetchImage: after(30),
  // up to 13 requests one after another, 8 s each, and MusicBrainz asks for 1.1 s between its own
  songLookup: after(13 * 8 + 15),
  updateCheck: after(5 * GIT + UPDATE_FETCH),
  updatePrepare: TRANSFER,
  updateNow: TRANSFER, // an AppImage downloads before this answers
  updateProgress: LOCAL,
  updateEnded: LOCAL, // waits 5 s at most for an installer that is about to end

  // the system
  caelestia: LOCAL,
  chromiumLicenses: OPENER,
  version: LOCAL,
  appBuild: LOCAL,
  assistiveTech: LOCAL,
  fonts: after(30), // fc-list, system_profiler on a Mac, or PowerShell on Windows
  reveal: LOCAL,
  openURL: LOCAL,
  log: LOCAL, // one line appended to the log file
  diagnostics: LOCAL, // the last lines of the log, read from disk
  placeWindowButtons: LOCAL,
};
