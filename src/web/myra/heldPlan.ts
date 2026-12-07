// A reply that would add, move or edit more than 10 cards, or remove any, waits in the chat as a plan. Do it lands that
// same reply, with no second request to Claude, and Cancel leaves the board as it was. Skip plans lands it too, and
// then lands big changes straight away until Fenmyr closes. Anything else they write goes to her with the plan. One
// plan waits at a time, in memory; its message keeps the steps, so the chat still shows what she proposed once it stops
// waiting. While it waits, the board shows it as a preview (planPreview.ts).
import { answerOf, asksFirst, weigh } from '../../shared/askFirst.ts';
import { type Step, summarySteps } from '../../shared/changeSummary.ts';
import type { ChatAction, PlanEnd } from '../../shared/chat.ts';
import type { PlanAsk } from '../../shared/ops.ts';
import { uid } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { boardRevision, save } from '../core/history.ts';
import { session } from '../core/state.ts';
import { settings } from '../settings/settings.ts';
import { nudge } from '../ui/away.ts';
import { textField } from '../ui/dom.ts';
import type { Piece } from './acts.ts';
import { applyHeld, asItWouldLand, type Planned, planHeld, planNewBoard, Turn } from './apply.ts';
import type { HeldReply, NoteUsed } from './applyTypes.ts';
import { addMsg, chatKeep, renderChat } from './chatLog.ts';
import { chatOpen, myraOpen, renderHint } from './chatWindow.ts';
import { react } from './react.ts';
import { noEmoji } from './replyText.ts';
import { reply, type SayAction } from './say.ts';

type PlanAct = Extract<ChatAction, { kind: 'plan' }>;
// parts: the cards each step covers, in the order of act.steps
type Waiting = { act: PlanAct; board: string; planned: Planned; parts: string[][] };

let waiting: Waiting | null = null;
// The board's preview follows the plan that waits, and her answer or theirs puts one there or takes it off with no input
// and no card changed, so each says so to the frame loop that draws it.
function wait(w: Waiting | null) {
  waiting = w;
  nudge();
}
// Skip plans from the button on a plan, which lasts until Fenmyr closes: it is never saved, so it is no setting. The
// setting skips them for good, and this is the only place that asks whether either does.
let skipped = false;
const skipping = () => skipped || settings.skipPlans;
// The flag and the line in Settings → Myra that offers the way back change together, so they never disagree.
function setSkipped(on: boolean) {
  skipped = on;
  $('skipNote').hidden = !on;
}
/** Settings' Bring plans back: plans are skipped no longer, unless the setting says so. Nothing is said in the chat,
 *  since the line in Settings going is its answer. */
export const bringPlansBack = () => setSkipped(false);
// the step the pointer is on, whose part of the preview is lit
let hot: number | null = null;
// plans whose Do it is waiting its turn behind a reply still to come
const landing = new Set<string>();

const LEAD = 'Here’s my plan. Nothing changes until you say so.';
const SKIPPING =
  'I’ll make big changes straight away until you close Fenmyr. Skip plans in Settings → Myra keeps it that way.';
const SKIP_TIP = 'Do this, and make big changes straight away until Fenmyr closes';
const BACK = 'Plans are back. I’ll show you big changes first.';
const BACK_BUT = 'Skip plans is still on in Settings → Myra, so I’ll still make big changes straight away.';
const FAILED =
  'Something went wrong part way, so I’ve put the board back as it was. The plan is still here if you want to try again.';

type State = 'waiting' | 'landing' | PlanEnd | 'dropped';
const HEAD: Record<State, string> = {
  waiting: 'If you say yes',
  landing: 'Doing it…',
  done: 'Done',
  left: 'Not done · changed since the plan',
  cancelled: 'Cancelled · nothing changed',
  replaced: 'Replaced by the plan below',
  superseded: 'Replaced by the change below',
  dropped: 'Not done',
};
const stateOf = (a: PlanAct): State =>
  waiting?.act.plan === a.plan ? 'waiting' : landing.has(a.plan) ? 'landing' : (a.ended ?? 'dropped');

// What a reply would do, counted and worded: on this board, or on the board a template opens for it.
// A template's own board isn't open, so none of its steps has a part on this one.
function outline({ held, record, changes }: Planned): { weight: ReturnType<typeof weigh>; steps: Step[] } {
  const tpl = held.template;
  if (tpl?.mode !== 'new') return { weight: weigh(record, changes), steps: summarySteps(record, changes) };
  const own = planNewBoard(held, tpl.template);
  return {
    weight: weigh(own.record, own.changes),
    steps: [
      `+ 1 board from the template “${tpl.template.name}”`,
      ...summarySteps(own.record, own.changes).map(s => s.line),
    ].map(line => ({ line, cards: [] })),
  };
}

// Her answer as it arrives: it lands at once, or it waits as a plan. `about`: the plan that was waiting when the
// message was sent. An answer that changes the board replaces it and waits as a plan however small, since they are
// looking at one; words alone leave it waiting, `dropPlan` cancels it, and `doPlan`, their yes to it as it stands, lands
// the plan as held after her words.
export async function settle(turn: Turn, held: HeldReply, about: string | null) {
  if (!turn.stillOpen()) return;
  const w = waiting?.act.plan === about ? waiting : null;
  if (w && held.reply.doPlan) {
    wait(null);
    if (held.reply.say) reply(noEmoji(held.reply.say), 9000);
    return land(turn, w);
  }
  const planned = planHeld(held),
    { weight, steps } = outline(planned),
    changes = planned.record.cards.length + planned.record.wires.length > 0 || held.template?.mode === 'new',
    holds = changes && !skipping() && (w !== null || asksFirst(weight));
  if (w && (changes || held.reply.dropPlan)) end(w, !changes ? 'cancelled' : holds ? 'replaced' : 'superseded');
  if (holds) return hold(planned, steps);
  await applyHeld(turn, held);
}

function hold(planned: Planned, steps: Step[]) {
  if (waiting) end(waiting, 'replaced');
  const act: PlanAct = { kind: 'plan', plan: uid(), steps: steps.map(s => s.line) };
  wait({ act, board: session.board.id, planned, parts: steps.map(s => s.cards) });
  hot = null;
  reply(LEAD, 0, [act]);
  renderHint();
}

// The plan's message is drawn again, and saved with the board when chats are.
function redraw() {
  if (chatKeep() === 'board') save();
  renderChat();
  renderHint();
}

function end(w: Waiting, how: PlanEnd) {
  if (waiting === w) wait(null);
  w.act.ended = how;
  redraw();
}

// the person turned it down, by Cancel or a typed no; her own reply dropping it isn't theirs to sigh at
function dismiss(w: Waiting) {
  end(w, 'cancelled');
  react('planDismissed');
}

// It stops waiting at once, so a second press finds nothing, and lands when its turn comes.
function doIt(w: Waiting) {
  if (waiting !== w) return Promise.resolve();
  wait(null);
  landing.add(w.act.plan);
  redraw();
  return Turn.take(turn => land(turn, w), w.board);
}

// The held reply lands as planned, less what the person changed since. It is done before it lands, since a template
// opens its own board first. If the board part fails, the board is put back and the plan waits again, unless that
// template's board is open by then.
async function land(turn: Turn, w: Waiting) {
  landing.delete(w.act.plan);
  if (!turn.stillOpen()) return;
  end(w, 'done');
  try {
    if ((await applyHeld(turn, w.planned.held, w.planned))?.leftAll) end(w, 'left');
    else react('planDone');
  } catch {
    delete w.act.ended;
    if (session.board.id === w.board && !waiting) wait(w);
    redraw();
    reply(FAILED, 0);
  }
}

// Do it, and big changes land straight away until Fenmyr closes. The setting is left as it is. Her line comes once the
// plan has landed, since landing draws the chat again, which would drop the button on a line said before it.
async function skipPlans(w: Waiting) {
  if (waiting !== w) return;
  setSkipped(true);
  await doIt(w);
  reply(SKIPPING, 0, [backButton()]);
}

// A line she says may still show in the bubble and in the chat, so its button acts once, however often it is pressed.
// Settings may have brought plans back by then, which leaves it nothing to do.
function backButton(): SayAction {
  let used = false;
  return {
    label: 'Bring plans back',
    ghost: true,
    run: () => {
      if (used || !skipped) return;
      used = true;
      bringPlansBack();
      reply(settings.skipPlans ? BACK_BUT : BACK);
    },
  };
}

// Nothing is sent: they write what to change, and it goes with the plan.
function changePlan() {
  if (!chatOpen()) myraOpen(true);
  textField('mcInput').focus();
}

// What Do it would land now, and the cards it would leave since they changed after the plan, worked out again only
// when the board saves. A card she would only move, which they moved since, stays where they put it, so she leaves it
// too.
let lands: { key: string; land: ReturnType<typeof asItWouldLand>; left: ReadonlySet<string> } | null = null;
function landsNow(w: Waiting) {
  const key = `${w.act.plan}|${boardRevision()}`;
  if (lands?.key === key) return lands;
  const land = asItWouldLand(w.planned),
    moved = new Set(w.planned.changes.moved),
    left = [...land.skipped, ...land.theirPlace.filter(c => moved.has(c.id))];
  lands = { key, land, left: new Set(left.map(c => c.id)) };
  return lands;
}

// the cards Do it would leave, as the plan's message last showed them
let drawnLeft = '';
const leftKey = (w: Waiting, left: ReadonlySet<string>) => `${w.act.plan}|${[...left].join()}`;

// A step that covers cards they changed since says she will leave them, and dims when she would leave all of them.
function stepsNow(w: Waiting) {
  const { left } = landsNow(w),
    dim = new Set<number>();
  drawnLeft = leftKey(w, left);
  const lines = w.act.steps.map((line, i) => {
    const cards = w.parts[i] ?? [],
      n = cards.filter(id => left.has(id)).length,
      all = n === cards.length;
    if (!n) return line;
    if (all) dim.add(i);
    return `${line} · ${all ? '' : `${n} `}changed since, so I’ll leave ${n === 1 ? 'it' : 'them'}`;
  });
  return { lines, dim };
}

// The steps say again what she will leave, in place wherever they show, in the chat and in her bubble, open or not, so
// nothing scrolls or plays its entrance again.
function restep(w: Waiting) {
  const { lines, dim } = stepsNow(w);
  for (const box of document.querySelectorAll(`.m-summary[data-plan="${w.act.plan}"]`))
    box.querySelectorAll('li').forEach((li, i) => {
      li.textContent = lines[i] ?? '';
      li.classList.toggle('dim', dim.has(i));
    });
}

/** The waiting plan as the board preview draws it, asked in every frame of the loop in ui/away.ts. key: changes when what Do it would land does.
 *  When the cards it would leave change, its steps say so. */
export function waitingNow() {
  const w = waiting;
  if (!w) return null;
  const { key, land, left } = landsNow(w);
  if (leftKey(w, left) !== drawnLeft) restep(w);
  return { id: w.act.plan, key, planned: w.planned, parts: w.parts, hot, land, left };
}

function hotStep(i: number | null) {
  hot = i;
}

// A function declaration: VIEW reads it while the modules load, inside an import cycle.
export function planPieces(a: PlanAct): Piece[] {
  const state = stateOf(a),
    w = waiting?.act.plan === a.plan ? waiting : null,
    now = w && stepsNow(w),
    steps: Piece = { slot: 'summary', head: HEAD[state], lines: a.steps, numbered: true, cls: `plan ${state}` },
    pieces: Piece[] = [now ? { ...steps, lines: now.lines, dim: now.dim, hover: hotStep, plan: a.plan } : steps];
  if (w)
    pieces.push(
      { slot: 'reply', button: { label: 'Do it', after: 'stay', run: () => doIt(w) } },
      { slot: 'reply', button: { label: 'Change the plan', ghost: true, after: 'stay', run: changePlan } },
      { slot: 'reply', button: { label: 'Cancel', ghost: true, after: 'stay', run: () => dismiss(w) } },
      {
        slot: 'reply',
        button: { label: 'Skip plans', ghost: true, title: SKIP_TIP, after: 'stay', run: () => skipPlans(w) },
      },
    );
  return pieces;
}

// A typed yes, no or "just do it", which is Skip plans, while a plan waits answers it here, with no request to Claude.
// Null when it isn't one.
export function answerPlan(q: string): Promise<void> | null {
  const w = waiting,
    said = w && answerOf(q);
  if (!w || !said) return null;
  if (!chatOpen()) myraOpen(true);
  addMsg('me', q);
  if (said === 'do') return doIt(w);
  if (said === 'skip') return skipPlans(w);
  dismiss(w);
  return Promise.resolve();
}

export const planWaits = () => waiting !== null;

// The plan stops waiting, in memory only, so its message reads Not done: another board opened, or the chat that held
// its buttons was put away or cleared.
export function dropPlan() {
  wait(null);
  renderHint();
}

// The waiting plan as it goes with the next message: what it answered, her reply without her words, its steps, and
// the notes she read for it, so a changed plan can still place them.
export function planAsk(): { id: string; ask: PlanAsk; used: NoteUsed[] } | null {
  if (!waiting) return null;
  const { act, planned } = waiting,
    { say: _say, next: _next, pages: _pages, ...board } = planned.held.reply;
  return {
    id: act.plan,
    ask: { request: planned.held.q, reply: JSON.stringify(board), steps: act.steps },
    used: planned.held.ctx.used,
  };
}

// The board's lists if the waiting plan landed now, which Do it then lands: for tests.
export const heldLists = () => (waiting ? asItWouldLand(waiting.planned).lists : null);
