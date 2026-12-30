import { windowOf } from '../../shared/contextFit.ts';
import type { SongLyrics } from '../../shared/ops.ts';
import { parentOf } from '../cards/collection.ts';
import { codeOf, messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { timerRequest } from '../features/duration.ts';
import { clearGlow, runTimerRequest } from '../features/timer.ts';
import { settings } from '../settings/settings.ts';
import { elementById, textField } from '../ui/dom.ts';
import { aiGrants, gatherVault, gatherVaultTasks, readAdded, type VaultTasksUsed } from '../vault/ask.ts';
import { animIntent, animRequest, pickAnim, playAnim } from './anim.ts';
import { holdReply, Turn } from './apply.ts';
import type { Picked } from './applyTypes.ts';
import { AskRun } from './askRun.ts';
import { fitBoard } from './boardFit.ts';
import { cardPicturesOf, NO_CARD_PICTURES, withNoPicture } from './cardPictures.ts';
import { clearedCount, initDraft } from './chatDraft.ts';
import { initExpand, setExpanded } from './chatExpand.ts';
import { initChatInput, setChatText } from './chatInput.ts';
import { addMsg, archiveChat, chatKeep, chatLog, renderChat } from './chatLog.ts';
import { chatOpen, myraOpen, renderHint } from './chatWindow.ts';
import { giveBack } from './giveBack.ts';
import { answerPlan, dropPlan, planAsk, settle } from './heldPlan.ts';
import { showConnections } from './helpers.ts';
import { modelLists } from './modelPicker.ts';
import { initPasted } from './pasted.ts';
import { dropWonder, initPerch, wonderIfEmpty } from './perch.ts';
import { react } from './react.ts';
import { parseAnswer } from './replyText.ts';
import type { SayAction } from './say.ts';
import { reply } from './say.ts';
import { askFilesOf, fromApp, type Sees } from './sees.ts';
import { initSeesAdd } from './seesAdd.ts';
import { takeSees } from './seesStrip.ts';
import { askToName } from './sketchAsk.ts';
import { chatSketches, sketchPictures, sketchTokens } from './sketchSees.ts';
import { initSlashMenu, slash } from './slash.ts';
import { initStatus, noteSignIn, paintStatus, startJob } from './status.ts';
import { initStop } from './stopWork.ts';
import { tidyNotes } from './tidyNotes.ts';
import { dropVibe, isReadingAsk, vibeAsk, vibeSees } from './vibeHeld.ts';

// set when Claude Code answered that it isn't signed in, so the next offline line offers the how-to
let signinHint = false;

// true when the sentence was something she could do without thinking, and false when all she did was say she can't
function offlineMyra(q: string, why: string): boolean {
  // she just learned she can't think, so the header stops saying Ready
  paintStatus();
  const tr = timerRequest(q);
  if (tr) {
    runTimerRequest(tr, true);
    return true;
  }
  const an = animIntent(q);
  if (an) {
    playAnim(an === '*' ? pickAnim() : an);
    return true;
  }
  if (/group|sort|organi[sz]e|tidy|line up/i.test(q)) {
    const n = tidyNotes();
    if (n) {
      reply(`I lined your ${n} notes up in tidy rows ✦ ${why}`, 9000);
      return true;
    }
  }
  reply(
    `${why} Everything else on the board works without me thinking ✦`,
    0,
    (appState.haveClaude === false || signinHint) && settings.ai
      ? [{ label: 'Show me how to connect', run: () => Fenmyr.openURL(GUIDE) }]
      : [],
  );
  signinHint = false;
  return false;
}

// the step-by-step page for connecting Claude Code
export const GUIDE = 'https://github.com/chiangs/fenmyr#connections';

// the web demo: Myra tidies for real, and for anything that needs AI she points you to the desktop app
export const getApp = () => Fenmyr.openURL(Fenmyr.getURL || 'https://github.com/chiangs/fenmyr/releases/latest');
// the button under her web-demo lines: get the desktop app
export let DL: SayAction[] = [];

function webMyra(q: string) {
  const tr = timerRequest(q);
  if (tr) {
    runTimerRequest(tr, true);
    return;
  }
  const an = animIntent(q);
  if (an) {
    playAnim(an === '*' ? pickAnim() : an);
    return;
  }
  const notes = session.board.cards.filter(c => c.type === 'note' && !parentOf(c.id));
  if (/group|sort|organi[sz]e|tidy|line up/i.test(q) && notes.length)
    return void offlineMyra(q, 'In the desktop app I can sort them by theme too, with Claude.');
  const what = /mobbin/i.test(q)
    ? 'Mobbin lives in your Claude account, and I can only reach it from the desktop app.'
    : /higgsfield|photo|picture|image/i.test(q)
      ? 'Making pictures with Higgsfield happens in the desktop app, where I can check the price with you first.'
      : 'I think with Claude Code, and that lives in the desktop app.';
  reply(
    `I'd love to help with that! ${what} Download me and I'll connect to your Claude, Mobbin and Higgsfield ✦`,
    0,
    DL,
  );
}

const leftOut = (titles: string[]) => {
  const names = titles.map(t => `“${t}”`).join(', '),
    them = titles.length === 1 ? 'it' : 'them';
  return `I can’t read ${names} from your vault any more, so I left ${them} out.`;
};

export let animAskedAt = 0;
export let timerAskedAt = 0;

// A question as it was asked. `did`: what the app already did for the sentence; `sees`: what the "Myra sees" strip sent
// with it.
// `words`: the sentence when the person typed it, which a refusal puts back in the input; `cleared`: the Clear all chats
// count it was asked at.
type Asked = {
  q: string;
  confirmed: boolean;
  did: string[];
  sees: Sees;
  board: string;
  words: string;
  cleared: number;
};

// The person's line shows at once, and so does what the app can do for the sentence by itself (a timer, an
// animation). Her answer waits its turn, so it sees the board the previous reply left, but it keeps the selection, the
// vaults and the web the question was sent with. `sees`: a question asked again keeps what it was first sent with. A
// plain yes or no they typed to a waiting plan is answered here, with no request to Claude; a button such as an old
// "Yes" may be about something else, so it goes to her with the plan. `echo`: false for the app's own words, which add no
// line as the person's, or the words to show for it (`confirmed` also sends a go-ahead to spend credits). `lyrics`: sent with this question alone.
export function ask(
  q: string,
  confirmed = false,
  sees?: Sees,
  typed = false,
  echo: boolean | string = true,
  lyrics: SongLyrics[] = [],
) {
  const answered = typed && !confirmed ? answerPlan(q) : null;
  if (answered !== null) return answered;
  const asked: Asked = {
    q,
    confirmed,
    did: confirmed || isReadingAsk(q) || fromApp(sees) ? [] : actOnSentence(q),
    sees: sees ?? vibeSees(session.board.id, takeSees()),
    board: session.board.id,
    words: typed && !confirmed ? q : '',
    cleared: clearedCount(),
  };
  if (!chatOpen()) myraOpen(true);
  const mine = confirmed || !echo ? undefined : addMsg('me', typeof echo === 'string' ? echo : q),
    run = new AskRun(asked.board, mine);
  // stoppable from now until it ends, whichever way, so one waiting behind another can be stopped too
  return Turn.take(turn => answer(turn, asked, run, lyrics).finally(() => run.end()), session.board.id);
}

// what the app already did for this sentence, so her answer can go with it
function actOnSentence(q: string) {
  const did: string[] = [];
  const an = animRequest(q);
  if (an) {
    animAskedAt = Date.now();
    const n = an === '*' ? pickAnim() : an;
    if (playAnim(n, false)) did.push(`played her ${n} animation`);
  }
  const tr = timerRequest(q);
  if (tr) {
    timerAskedAt = Date.now();
    did.push(runTimerRequest(tr));
  }
  return did;
}

async function answer(turn: Turn, asked: Asked, run: AskRun, lyrics: SongLyrics[]) {
  const { q, confirmed, did, sees } = asked,
    // the words the app sends from facts of its own aren't a request to tidy, set a timer or play an animation
    heard = isReadingAsk(q) || fromApp(sees) ? '' : q;
  // every way out before her answer arrives gives the message back, so a long one is never lost
  const unsent = () => giveBack({ board: asked.board, words: asked.words, added: sees.added, cleared: asked.cleared });
  const cannot = (why: string) => {
    if (!offlineMyra(heard, why)) unsent();
  };
  // a stopped question leaves everything as it was, the box too, so none of the ways out below says anything
  if (run.stopped) return;
  if (!turn.stillOpen()) return unsent();
  if (Fenmyr.web) return webMyra(q);
  if (!settings.ai) return cannot('My thinking is switched off in Settings, so I can only do simple tidying.');
  if (appState.haveClaude === false) {
    await showConnections(true);
    if (run.stopped) return;
    if (appState.haveClaude === false)
      return cannot("I need Claude Code on this computer to think. It's a one-time setup with your Claude account.");
  } // look again first: they may have just set it up
  if (!navigator.onLine)
    return cannot("You're offline, so I can't think with Claude right now. I'll be back when the internet is.");
  // what she is sent is read from the open board, so a board opened while she looked for Claude Code sends nothing
  if (!turn.stillOpen()) return unsent();
  if (confirmed) addMsg('myra', 'Making it… this can take a minute ✦');
  const job = startJob({ kind: 'thinking' });
  run.working(job);
  const ctx: Picked & { tasks: VaultTasksUsed | null; web: boolean } = {
    asked: false,
    used: [],
    tasks: null,
    web: sees.web && !!settings.webAccess,
    sees,
  };
  // a vault whose access was taken away after the question was sent is not read, nor a note added from it
  const grants = aiGrants(session.board).filter(g => sees.vaults.includes(g.vault)),
    chosen = await readAdded(
      sees.added.flatMap(a => (a.kind === 'note' ? [a] : [])),
      aiGrants(session.board),
    ),
    files = askFilesOf(sees.added);
  // a board opened while her notes were read: nothing is sent, nor said in the chat of the board now open
  const left = () => {
    job.end();
    unsent();
  };
  if (!turn.stillOpen()) return left();
  if (chosen.refused.length) addMsg('myra', leftOut(chosen.refused));
  if (grants.length) {
    ctx.asked = true;
    try {
      ctx.tasks = await gatherVaultTasks(q, grants);
      ctx.used = ctx.tasks ? [] : await gatherVault(q, grants);
      // ignores on purpose: reading a vault skips the one it can't read, so she answers without notes
    } catch (_e) {}
  }
  if (!turn.stillOpen()) return left();
  // the notes they chose go first, so the cap on notes never drops one
  ctx.used = [...chosen.used, ...ctx.used];
  const notes = (ctx.tasks ? ctx.tasks.notes : 0) + ctx.used.length;
  if (notes) job.show({ kind: 'reading', notes });
  // a plan waiting now goes with the message, and so do the notes she read for it
  const plan = confirmed ? null : planAsk();
  ctx.used = [...ctx.used, ...(plan?.used ?? [])].filter(
    (n, i, all) => all.findIndex(m => m.vault === n.vault && m.rel === n.rel) === i,
  );
  const canVault = !ctx.asked && aiGrants(session.board).length > 0;
  let reached = false;
  try {
    const picked = new Set(sees.sel),
      drawn = chatSketches(session.board.cards, picked, session.board.wires),
      sketches = await sketchPictures(drawn, session.board.cards),
      cards = sees.pictures ? await cardPicturesOf(session.board.cards, picked, sketches.ids) : NO_CARD_PICTURES;
    if (run.stopped) return;
    if (!turn.stillOpen()) return unsent();
    const count = sketches.files.length + cards.pictures.length,
      pictures = { count, tokens: sketchTokens(drawn, session.board.cards) + cards.tokens },
      { board, use } = fitBoard(picked, windowOf(modelLists(), settings.myraModel), pictures, run.mine);
    ctx.use = withNoPicture(use, cards);
    const asking = Fenmyr.ask(
      (window.myraName && window.myraName !== 'Myra'
        ? `(The person named you ${window.myraName}. That's your name now; sign off and refer to yourself that way.) `
        : '') +
        q +
        (did.filter(Boolean).length
          ? ` (The app has already done this for them: ${did.filter(Boolean).join('; ')}. Do not claim you cannot. Answer in a short line.)`
          : ''),
      board,
      confirmed,
      {
        mobbin: settings.mobbin,
        higgs: settings.higgs,
        web: ctx.web,
        canVault,
        vaultNotes: ctx.used.map(n => ({ vault: n.vault, path: n.rel, title: n.title, tags: n.tags, text: n.text })),
        ...(ctx.tasks ? { vaultTasks: { items: ctx.tasks.items, summary: ctx.tasks.summary } } : {}),
        ...(files.length ? { files } : {}),
        ...(sketches.files.length ? { sketches: sketches.files } : {}),
        ...(cards.pictures.length ? { cardPictures: cards.pictures } : {}),
        ...(cards.noPicture ? { noPicture: cards.noPicture } : {}),
        ...(plan ? { plan: plan.ask } : {}),
        vibe: vibeAsk(asked.board, lyrics),
        id: run.id,
      },
    );
    run.sent();
    const raw = await asking;
    // An answer that was already on its way when Stop was pressed is dropped whole. Once the check is passed, the answer
    // lands as one and Stop is not offered, so no change is ever half made.
    if (run.stopped) return;
    run.end();
    reached = true;
    noteSignIn(false);
    const held = await holdReply(parseAnswer(raw, lyrics), q, ctx);
    await settle(turn, held, plan?.id ?? null).then(() => askToName(drawn, 'question', held.reply.nameSketches));
  } catch (err) {
    // the stop killed the call, which then fails for want of an answer: that is no failure to report
    if (run.stopped) return;
    const why = messageOf(err);
    const code = codeOf(err);
    // once her answer is in, a failure is in applying it, and what the person sent has been read
    const cant = (line: string) => (reached ? offlineMyra(heard, line) : cannot(line));
    if (code === 'not-sent') {
      reply(why);
      return unsent();
    }
    if (code === 'no-claude') {
      appState.haveClaude = false;
      return cant("I need Claude Code on this computer to think. It's a one-time setup with your Claude account.");
    }
    if (code === 'signin') {
      signinHint = true;
      noteSignIn(true);
      return cant(
        "Claude Code is here, but it isn't signed in yet. Open a terminal, type claude, and sign in with a Claude Pro or Max account.",
      );
    }
    reply(`Hmm, I couldn't reach Claude: ${why}`);
    // after `finally` has ended the job, since she doesn't react while she is still answering
    queueMicrotask(() => react('askFailed'));
    if (!reached) unsent();
  } finally {
    job.end();
  }
}
export function initChat() {
  initStatus();
  // with the chat open she perches at the start of its header, and hops back to her box when it closes
  initPerch();

  // her box only opens the chat; the chat's own rules close it
  $('mPill').onclick = () => {
    clearGlow();
    const was = chatOpen();
    myraOpen(true);
    if (!was) wonderIfEmpty();
  };

  appState.histOpen = false;

  $('mcNew').onclick = () => {
    if (session.board?.kind === 'prototype') return;
    setExpanded(false);
    dropPlan();
    dropVibe();
    dropWonder();
    archiveChat();
    if (chatKeep() === 'board') {
      session.board.chat = [];
      save();
    } else chatLog().length = 0;
    appState.histOpen = false;
    renderChat();
    textField('mcInput').focus();
    if (!chatLog().length) playAnim('curious', false);
  };
  // a fresh, empty chat: she tilts her head and wonders what you will ask
  $('mcHist').onclick = () => {
    setExpanded(false);
    appState.histOpen = !appState.histOpen;
    renderChat();
  };

  const chatIn = textField('mcInput'),
    chatForm = elementById('mcForm', HTMLFormElement);
  chatForm.onsubmit = e => {
    e.preventDefault();
    const q = chatIn.value.trim();
    setChatText('');
    setExpanded(false);
    if (!q) return;
    if (q[0] === '/') return slash(q);
    renderHint();
    void ask(q, false, undefined, true);
  };

  initChatInput();
  initStop();
  initDraft();
  initPasted();
  initExpand();
  initSlashMenu();
  initSeesAdd();

  $('mChat').addEventListener('pointerdown', e => e.stopPropagation());

  appState.haveClaude = null;

  DL = [
    { label: 'Download Fenmyr ✦', run: getApp },
    { label: 'Keep playing', quiet: true, run: () => {} },
  ];
  appState.aiAnimAt = 0;
}
