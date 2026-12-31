import { parentOf } from '../cards/collection.ts';
import { appState, session } from '../core/state.ts';
import { timerRequest } from '../features/duration.ts';
import { type Acted, runTimerRequest } from '../features/timer.ts';
import { settings } from '../settings/settings.ts';
import { animIntent, pickAnim, playAnim } from './anim.ts';
import { DL, GUIDE } from './links.ts';
import type { Offer } from './localOffer.ts';
import { reply, type SayAction } from './say.ts';
import { paintStatus } from './status.ts';
import { tidyNotes } from './tidyNotes.ts';

// What Myra does and says when she can't think: what the app can do for the sentence by itself, or why she can't.

// set when Claude Code answered that it isn't signed in, so the next offline line offers the how-to
let signinHint = false;
export const hintSignIn = () => {
  signinHint = true;
};

/** Why she can't think with Claude, with what the person can do about it: a local model that could do this (`or`), or what
 *  works without her, and how to connect Claude Code when it is that which is missing. */
export function withoutClaude(why: string, or?: Offer): Offer {
  const connect = (appState.haveClaude === false || signinHint) && settings.ai,
    acts: SayAction[] = connect
      ? [{ label: 'Show me how to connect', quiet: !!or?.other, run: () => Fenmyr.openURL(GUIDE) }]
      : [];
  signinHint = false;
  return {
    words: `${why} ${or?.words ?? 'Everything else on the board works without me thinking ✦'}`,
    acts: [...(or?.acts ?? []), ...acts],
    other: !!or?.other,
  };
}

/** Does what the app can do for a sentence without her thinking, and otherwise says `offer`. What it did as the sentence was
 *  sent (`acted`) is said and not done again. True when it was something it
 *  could do, and false when all she did was say she can't. Rows aren't what someone who asked for notes to be sorted wanted,
 *  so she lines them up only when no other model could be asked. */
export function offlineMyra(q: string, why: string, offer = withoutClaude(why), acted: readonly Acted[] = []): boolean {
  // she just learned she can't think, so the header stops saying Ready
  paintStatus();
  if (acted.length) {
    const lines = acted.flatMap(a => (a.line ? [a.line] : []));
    if (lines.length) reply(lines.join(' '));
    return true;
  }
  const an = animIntent(q);
  if (an) {
    playAnim(an === '*' ? pickAnim() : an);
    return true;
  }
  if (!offer.other && /group|sort|organi[sz]e|tidy|line up/i.test(q)) {
    const n = tidyNotes();
    if (n) {
      reply(`I lined your ${n} notes up in tidy rows ✦ ${why}`, 9000);
      return true;
    }
  }
  reply(offer.words, 0, offer.acts);
  return false;
}

export function webMyra(q: string) {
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
