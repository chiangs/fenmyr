import type { Edit } from '../../shared/boardEdits.ts';
import type { MyraReply } from '../../shared/myraReply.ts';
import type { Chattiness } from '../../shared/ops.ts';
import { copyCards, pasteCards } from '../canvas/clipboard.ts';
import { fit } from '../canvas/handles.ts';
import { recount, setOffView } from '../canvas/offView.ts';
import { renderAll, renderCard } from '../canvas/render.ts';
import { selectOnly, selectWire } from '../canvas/selection.ts';
import { renderTray } from '../canvas/tray.ts';
import { applyView } from '../canvas/view.ts';
import { saveCounts, takeEdits } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { liveEditor } from '../docs/editor.ts';
import { docPrintHTML } from '../docs/pdf.ts';
import { startEdit } from '../edit/editing.ts';
import {
  DUE_FIRED,
  DUE_KEY,
  dueAnnounce,
  dueArm,
  dueHeld,
  dueState,
  lsRead,
  setDue,
  slashDue,
} from '../features/due.ts';
import { durText, parseTimer, timerRequest } from '../features/duration.ts';
import { runTemplate, templateEntries } from '../features/templateList.ts';
import { saveAsTemplate, saveWithDialog, useTemplate } from '../features/templates.ts';
import { currentPose, timer, timerCheck } from '../features/timer.ts';
import { pendingCalls, pendingOps } from '../hostCall.ts';
import { TIMEOUTS } from '../hostTimeouts.ts';
import { addBoardHere, addFolderHere } from '../library/addHere.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { createBoard, createExample, createFolder, createProject, currentPlace } from '../library/create.ts';
import { addDemoProject, demoProjectId } from '../library/demoProject.ts';
import { openHome } from '../library/home.ts';
import { nestBoard } from '../library/nesting.ts';
import { openNewProject } from '../library/newProject.ts';
import { openBoard } from '../library/openBoard.ts';
import { refreshBoards, renameBoard } from '../library/rowMenu.ts';
import { boardsIn, moveBoard, putFolder } from '../library/tree.ts';
import { players } from '../media/audio.ts';
import { discardRecordings, recordingsRunning, stopRecordings } from '../media/recordings.ts';
import { vids } from '../media/video.ts';
import { card } from '../model/boards.ts';
import { ANIMS, animIntent, animName, animRequest, lastAnim, playAnim, stopAnim } from '../myra/anim.ts';
import { applyHeld, asItWouldLand, holdReply, planHeld, Turn } from '../myra/apply.ts';
import type { Picked } from '../myra/applyTypes.ts';
import {
  bdState,
  birthdayCheck,
  birthdayDue,
  birthdayFacts,
  celebrateBirthday,
  dayKey,
  hatOn,
  setBirthday,
} from '../myra/birthday.ts';
import { ask } from '../myra/chat.ts';
import { draftBoards } from '../myra/chatDraft.ts';
import { sentHeld } from '../myra/editSent.ts';
import { goo } from '../myra/goos.ts';
import { daily, greet, greeter, SLASH } from '../myra/greet.ts';
import { heldLists, planAsk, settle } from '../myra/heldPlan.ts';
import { dozeCheck, idleCheck, idleState } from '../myra/idle.ts';
import { perched, perchGoo } from '../myra/perch.ts';
import { forgetReactions, lastReaction, react } from '../myra/react.ts';
import { replyRecord } from '../myra/replyMemory.ts';
import { saidLines } from '../myra/say.ts';
import { buildUse } from '../myra/seesEstimate.ts';
import { nextBoards, peekSees } from '../myra/seesStrip.ts';
import { snapshot } from '../myra/snapshot.ts';
import { startJob } from '../myra/status.ts';
import { addStoppable, stoppable } from '../myra/stop.ts';
import { centerWorld } from '../panels/zoomMenu.ts';
import { unfit } from '../selbar/fit.ts';
import { drawOneRowAsPanel } from '../selbar/panel.ts';
import { placeSelbar } from '../selbar/selbar.ts';
import { settings } from '../settings/settings.ts';
import { addCard } from '../tools/penEdit.ts';
import { AWAY_BLUR_MS, AWAY_IDLE_MS, awayCheck, blurredAgo, isAway } from '../ui/away.ts';
import { scriptMoving } from '../ui/motion.ts';
import { menuOpen } from '../ui/popover.ts';
import { applyToolbar } from '../ui/toolbarConfig.ts';
import { openVaultPicker } from '../vault/ask.ts';
import { refreshVaultNotes } from '../vault/notes.ts';
import { editVaultAccess } from '../vault/vaults.ts';
import { PIECE_GROUPS } from '../wireframe/pieceGroups.ts';
import { PIECES } from '../wireframe/pieces.ts';
import { placePiece } from '../wireframe/placePiece.ts';
import { restack } from '../wireframe/stack.ts';
import { afterOnboarding } from './afterOnboarding.ts';
import { assistiveOn, onAssistive } from './assistive.ts';
import { betaBoardIdle } from './betaBoardMaker.ts';
import type { Way } from './coachCard.ts';
import { maybeNews } from './news.ts';
import { openSetup } from './onboarding.ts';
import { fittedBoard } from './start.ts';
import { startTour } from './tour.ts';
import type { TourStep } from './tourPlan.ts';
import { TOUR } from './tourSteps.ts';

// a reply driven from a test goes with what the strip would send now
const NO_VAULT: Omit<Picked, 'sees'> = { asked: false, used: [] };

// what tests reach through window.__fenmyr
const makeHooks = () => ({
  stopAnim,
  dueRelease: () => {
    appState.dueHold = false;
    if (dueHeld.length) dueAnnounce(dueHeld.splice(0));
  },
  greet,
  greeter,
  daily,
  dayKey,
  slashDue,
  setGreet: (g: boolean, chat: Chattiness) => {
    settings.greet = g;
    settings.chat = chat;
  },
  setDue,
  dueArm,
  dueState,
  dueRaw: () => lsRead(DUE_KEY, {}),
  dueFiredRaw: () => lsRead(DUE_FIRED, {}),
  copyCards,
  pasteCards,
  openBoard,
  // a build's write to a board, open or not
  changeBoard,
  // what dropping a board on another one calls
  nestBoard,
  curBoard: () => session.board,
  // the board whose opening fit has run, or null while the start-up timer is still pending
  fittedBoard,
  // what records now, which board each belongs to, and the two ways to end them: saved into their cards, or thrown away
  recordingsRunning: () => recordingsRunning().map(r => ({ card: r.card, board: r.board, kind: r.kind })),
  stopRecordings,
  discardRecordings,
  nextBoards,
  sentHeld,
  // what a build from the cards `sel` would take of a window of `window` tokens, as the chip's tooltip works it out
  buildUse: (sel: readonly string[], window: number) => buildUse(new Set(sel), window),
  draftBoards,
  // how long each op's call waits for the host before it fails (a test shortens them), and how many calls wait now, and
  // for which ops: quiet() waits for those
  callTimeouts: TIMEOUTS,
  pendingCalls,
  pendingOps,
  // the script motion under way, by name: what still() waits for beside the page's CSS animations and transitions
  scriptMoving,
  // whether the app counts a popup or a menu as open, so a test finds the buttons that open one by pressing each
  menuOpen,
  // how many changes the board has had and how far its writes have got, so a test waits for a write that began after its
  // own change, not for the top bar's word, which the write before it can also bring
  saves: saveCounts,
  // another computer's edits landing on the open board, as reading in a project's repo lands them
  takeEdits: (edits: Edit[]) => takeEdits(edits, renderAll),
  // every line Myra has said, oldest first, each with the labels of its buttons: a test waits for the whole line, or
  // counts how often she said it, instead of reading whichever line her bubble shows
  said: saidLines,

  refreshBoards: () => refreshBoards(),
  // what dropping a board or folder in the library calls
  moveBoard,
  // what renaming a board in the library calls
  renameBoard,
  putFolder,
  boardOrder: () => appState.boardOrder,
  boardsOf: (fid: string) => boardsIn(fid).map(b => b.name),
  slashNames: () => SLASH.filter(c => !c.dev).map(c => c.cmd),
  birthdayDue,
  birthdayCheck,
  setBirthday,
  bdSetting: () => settings.birthday,
  birthdayFacts,
  bdState,
  celebrateBirthday,
  bdActive: (ms: number, keyMs = 99999) => {
    appState.lastActive = Date.now() - ms;
    appState.lastKey = Date.now() - keyMs;
  },
  // whether assistive technology is on, and a listener for when that changes
  assistiveOn,
  onAssistive,
  // the away signal: how long a blur and a quiet spell last before it comes on, a blur dated back, and a check at once
  awayLimits: () => ({ blurMs: AWAY_BLUR_MS, idleMs: AWAY_IDLE_MS }),
  isAway,
  blurredAgo,
  awayCheck,
  hatOn: () => hatOn,
  timerRequest,
  durText,
  dizzyAuto: (v: boolean) => {
    appState.dizzyAuto = !!v;
    appState.toggleLog = [];
  },
  perchGoo,
  lastAnimName: () => lastAnim,
  perched: () => perched,
  idleCheck,
  idleState,
  dozeCheck,
  react,
  forgetReactions,
  lastReaction: () => lastReaction,
  // the look her sprite has while she works, whether there is room for its prop, and a job as the app starts one
  busyLook: () => goo.busyLook(),
  propRoom: () => goo.roomy(),
  startJob,
  // work for a board that Stop ends, as a question or a build is, and whether a board has any
  addStoppable,
  stoppable,
  playAnim,
  animRequest,
  animName,
  animIntent,
  animNames: () => ANIMS.map(a => a.name),
  currentPose: () => currentPose,
  timerState: () => timer,
  timerCheck,
  parseTimer,
  placePiece,
  PIECES,
  PIECE_GROUPS,
  newNote: (x = 0, y = 0) => {
    const w = centerWorld(),
      c = card('note', { color: 'white', title: '' });
    c.x = w.x + x;
    c.y = w.y + y;
    addCard(c);
    selectOnly([c.id]);
    startEdit(c.id);
    return c.id;
  },
  // starts typing in the part of a card that this selector finds, as a double-click on it does
  startEdit: (id: string, under?: string) =>
    startEdit(id, under ? document.querySelector(`#cards [data-id="${id}"] ${under}`) : null),
  selectWire,
  renderTray,
  ask,
  applyToolbar,
  renderCard,
  openVaultPicker,
  editVaultAccess,
  refreshVaultNotes,
  saveWithDialog,
  saveAsTemplate,
  useTemplate,
  runTemplate,
  templateEntries,
  selectOnly,
  restack,
  openSetup,
  // the core tour, whatever the board, or a table a test makes up; /tour and Take the tour ✦ start the one that fits it
  startTour: (table: readonly TourStep[] = TOUR, way?: Way) => startTour(table, way),
  afterOnboarding,
  betaBoardIdle,
  maybeNews,
  get board() {
    return session.board;
  },
  // a reply as if Claude had just sent it: it waits its turn behind any other
  applyMyra: (r: MyraReply, q = '', ctx = NO_VAULT) =>
    Turn.take(async turn => applyHeld(turn, await holdReply(r, q, { ...ctx, sees: peekSees() })), session.board.id),
  // a reply as if Claude had just sent it, through the check that holds a big one as a plan, and about any plan waiting
  answerMyra: (r: MyraReply, q = '', ctx = NO_VAULT) =>
    Turn.take(
      async turn => settle(turn, await holdReply(r, q, { ...ctx, sees: peekSees() }), planAsk()?.id ?? null),
      session.board.id,
    ),
  heldLists,
  replyRecord,
  previewMyra: async (r: MyraReply) => {
    const p = planHeld(await holdReply(r, '', { ...NO_VAULT, sees: peekSees() }));
    return { lists: asItWouldLand(p).lists, changes: p.changes };
  },
  fit,
  lib: () => snapshot().library,
  docEditor: liveEditor,
  docPrintHTML,
  openHome,
  openNewProject,
  addBoardHere,
  addFolderHere,
  createProject,
  createFolder,
  createBoard,
  createExample,
  // the demo project, from the files at `source` when a test has stood some up, and the id it was last added as
  addDemoProject,
  demoProjectId,
  currentPlace,
  get editing() {
    return session.editing;
  },
  get sel() {
    return [...session.sel];
  },
  get selWire() {
    return session.selWire;
  },
  // each card's player, by its id: videos, and voice memos
  videoPlayers: () => [...vids.entries()],
  memoPlayers: () => [...players.entries()],
  placeSelbar,
  // draws a bar of one row as the panel a bar of several rows is (and as the box it is again), for the test that holds one against the other
  barAsPanel: (on: boolean) => {
    drawOneRowAsPanel(on);
    unfit();
  },
  renderAll,
  // which cards are drawn: a full pass at once, and the switch that draws every card
  recountOffView: () => recount(true),
  setOffView,
  get view() {
    return session.view;
  },
  applyView,
});
export type TestHooks = ReturnType<typeof makeHooks>;

export function initTestHooks() {
  if (window.fenmyrHost?.test) window.__fenmyr = makeHooks();
}
