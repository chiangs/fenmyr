import { codeOf, messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { session, stillOn } from '../core/state.ts';
import { claudeWhy } from '../myra/helpers.ts';
import { GUIDE } from '../myra/links.ts';
import { afterLocal, orLocal } from '../myra/localOffer.ts';
import { localFor, type RunOn } from '../myra/runOn.ts';
import { type SayAction, say } from '../myra/say.ts';
import { startJob } from '../myra/status.ts';
import { esc } from '../ui/dom.ts';
import { mdToHTML } from './docText.ts';
import { docCard, ed } from './editor.ts';
import type { DocEditor } from './editorTypes.ts';
import { hidePop } from './menus.ts';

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
  const around = e.state.doc.textBetween(Math.max(0, from - 700), Math.min(size, to + 700), '\n');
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
    say(or ? `${why} ${or.words}` : why, 0, [...(or?.acts ?? []), { ...button, quiet: !!or?.other }]);
  };
  const words = follow(e, { from, to }, text);
  $('docview').classList.add('myra-busy');
  const job = startJob({ kind: 'rewriting' });
  $('dvSaved').textContent = 'Myra is rewriting…';
  try {
    const out = ((await Fenmyr.rewrite(text, how, doc.title || '', around, {}, local ?? on)) || '').trim();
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
    say('Rewritten ✦ Undo brings back your words.', 6000, [
      { label: 'Undo', run: () => e.chain().focus().undo().run() },
    ]);
  } catch (err) {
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
    words.end();
    $('docview').classList.remove('myra-busy');
    job.end();
    $('dvSaved').textContent = '';
  }
}
