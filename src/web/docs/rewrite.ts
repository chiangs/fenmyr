import { codeOf, messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { session, stillOn } from '../core/state.ts';
import { claudeWhy } from '../myra/helpers.ts';
import { GUIDE } from '../myra/links.ts';
import { afterLocal, nameOf, orLocal } from '../myra/localOffer.ts';
import { localFor, type RunOn } from '../myra/runOn.ts';
import { type SayAction, say } from '../myra/say.ts';
import { onLoading, startJob } from '../myra/status.ts';
import { addStoppable } from '../myra/stop.ts';
import { isStopKey } from '../myra/stopWork.ts';
import { esc } from '../ui/dom.ts';
import { mdToHTML } from './docText.ts';
import { docCard, ed } from './editor.ts';
import type { DocEditor } from './editorTypes.ts';
import { hidePop } from './menus.ts';
import { showRewriting } from './toolbar.ts';

type Range = { from: number; to: number };
// The doc can be typed in while she works, which moves the words she was given. Says where they are now, and nothing once
// they aren't the same words any more.
function follow(e: DocEditor, { from, to }: Range, text: string) {
  const at = { from, to },
    heard: Parameters<DocEditor['on']>[1] = ({ transaction }) => {
      at.from = transaction.mapping.map(at.from, 1);
      at.to = transaction.mapping.map(at.to, -1);
    };
  e.on('transaction', heard);
  return {
    now: (): Range | undefined =>
      at.from < at.to && e.state.doc.textBetween(at.from, at.to, '\n') === text ? { ...at } : undefined,
    end: () => void e.off('transaction', heard),
  };
}

// Puts her answer in the words' place and selects it, so what she changed is seen. A person who has gone on to something
// else keeps their place, since their next key would type over a selection.
function replace(e: DocEditor, { from, to }: Range, out: string) {
  const html = /\n/.test(out) ? mdToHTML(out) : esc(out),
    { selection } = e.state,
    elsewhere = selection.from !== from || selection.to !== to || !!document.activeElement?.matches('input, textarea');
  if (elsewhere) {
    e.chain().insertContentAt({ from, to }, html, { updateSelection: false }).run();
    return;
  }
  e.chain().focus().insertContentAt({ from, to }, html).run();
  e.commands.setTextSelection({ from, to: e.state.selection.from });
}

// ends the rewrite she is making, if there is one: one at a time, since her button is Stop until it has ended
let stopNow: (() => void) | null = null;

/** Stops her rewriting, and leaves the doc as it is. */
export const stopRewrite = () => stopNow?.();

/** The doc she is rewriting is being closed, or another is taking its place in the editor. */
export function leaveRewrite() {
  if (!stopNow) return;
  stopNow();
  say('That doc was closed before I finished, so I left it as it was.', 6000);
}

/** The shortcut her button names, for as long as the button is Stop. */
export function stopKey(e: KeyboardEvent) {
  if (!stopNow || !isStopKey(e) || e.isComposing) return;
  e.preventDefault();
  e.stopPropagation();
  stopNow();
}

// Shows her at work, and says when a local model has to load first, which can take a minute. Gives back what ends it.
function showWork(board: string, stop: () => void) {
  const foot = $('dvBusy'),
    tell = (words: string) => {
      // the chat's own line says it too, so where that shows a screen reader hears it alone
      const inChat = $('mcStatusSay').checkVisibility({ visibilityProperty: true });
      foot.setAttribute('aria-live', inChat ? 'off' : 'polite');
      foot.textContent = words;
    },
    job = startJob({ kind: 'rewriting' }),
    off = addStoppable({ board, stop }),
    quiet = onLoading(model => tell(model ? `Loading ${model}…` : 'Myra is rewriting…'));
  tell('Myra is rewriting…');
  showRewriting(true);
  return () => {
    off();
    quiet();
    job.end();
    foot.textContent = '';
    showRewriting(false);
  };
}

// ---------- Myra rewrites the words you selected ----------
// `on`: the model an offer named, for this rewrite alone
export async function rewrite(how: string, on?: RunOn) {
  hidePop();
  const e = ed,
    doc = docCard,
    boardId = session.board.id;
  if (!e || !doc) return;
  const { from, to } = e.state.selection;
  if (from === to) return;
  const text = e.state.doc.textBetween(from, to, '\n'),
    size = e.state.doc.content.size;
  const start = Math.max(0, from - 700),
    end = Math.min(size, to + 700),
    around = e.state.doc.textBetween(start, end, '\n'),
    before = e.state.doc.textBetween(start, from, '\n'),
    after = e.state.doc.textBetween(to, end, '\n');
  // stopped or ended, and then she says and changes nothing more
  let over = false;
  // read once, since the person can pick another model while this runs
  const local = localFor(on);
  // what an offer's button does: the same words again, if they are still there
  const again = (model: RunOn) => {
    if (ed !== e || docCard !== doc)
      return say('That doc is closed now. Open it, select the words and ask me again.', 8000);
    if (e.state.doc.content.size < to || e.state.doc.textBetween(from, to, '\n') !== text)
      return say('Those words have changed since. Select them and ask me again.', 8000);
    e.commands.setTextSelection({ from, to });
    return rewrite(how, model);
  };
  const connect = (label: string): SayAction => ({ label, run: () => Fenmyr.openURL(GUIDE) });
  const noClaude = async (why: string, button: SayAction) => {
    const or = await orLocal('rewrite', again);
    if (over) return;
    say(or ? `${why} ${or.words}` : why, 0, [...(or?.acts ?? []), { ...button, quiet: !!or?.other }]);
  };
  stopRewrite();
  const words = follow(e, { from, to }, text),
    id = crypto.randomUUID();
  const finish = () => {
    if (over) return;
    over = true;
    stopNow = null;
    words.end();
    done();
  };
  const stop = () => {
    finish();
    // ignores on purpose: the person has stopped waiting, and the host logs a call that fails
    Fenmyr.askStop(id).catch(() => {});
  };
  const done = showWork(boardId, stop);
  stopNow = stop;
  try {
    const sides = { before, after, id },
      out = ((await Fenmyr.rewrite(text, how, doc.title || '', around, sides, local ?? on)) || '').trim();
    if (over) return;
    if (!out) throw new Error('Myra came back empty-handed');
    // the editor is shared by every doc, so once this one is closed its words would land in another, or nowhere
    if (docCard !== doc || !stillOn(boardId)) {
      say('That doc was closed before I finished, so I left it as it was.', 6000);
      return;
    }
    const at = words.now();
    if (!at) {
      say('Those words changed while I was working, so I left the doc as it is.', 8000);
      return;
    }
    replace(e, at, out);
    const by = local ? ` by ${nameOf(local)}, on this computer` : '';
    say(`Rewritten${by} ✦ Undo brings back your words.`, 6000, [
      { label: 'Undo', run: () => e.chain().focus().undo().run() },
    ]);
  } catch (err) {
    if (over) return;
    const code = codeOf(err);
    const offer = afterLocal(err, again, local);
    if (offer) say(offer.words, 0, offer.acts);
    else if (code === 'no-claude')
      await noClaude(
        claudeWhy() ?? "I need Claude Code to rewrite things. It's a one-time setup with your Claude account.",
        connect('Show me how to connect'),
      );
    else if (code === 'signin')
      await noClaude(
        "Claude Code is here, but it isn't signed in yet. Open a terminal, type claude, and sign in.",
        connect('Show me how'),
      );
    else
      say(
        Fenmyr.native
          ? `Hmm, I couldn't rewrite that: ${messageOf(err)}`
          : 'Myra rewrites text with Claude in the desktop app ✦',
        8000,
      );
  } finally {
    finish();
  }
}
