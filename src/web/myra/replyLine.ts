import { leftWords } from '../../shared/contextFit.ts';
import type { Card } from '../../shared/model.ts';
import { offerOf, webPagesOf } from '../../shared/myraReply.ts';
import { session } from '../core/state.ts';
import { repoActs } from '../repo/myra.ts';
import { aiGrants, tasksLine } from '../vault/ask.ts';
import type { Act } from './acts.ts';
import type { HeldReply } from './applyTypes.ts';
import { ask } from './chat.ts';
import { guessNext, noEmoji } from './replyText.ts';
import type { SayAction } from './say.ts';

// what next: up to three, each once, as a person would type them
const nextOf = (list: readonly unknown[]) =>
  list
    .filter((t): t is string => typeof t === 'string')
    .map(t => noEmoji(t).trim())
    .filter(Boolean)
    .slice(0, 3);

// What she says once a reply has landed, with its buttons and how long the bubble stays. `touched`: the cards the reply
// made, moved or edited, each once. `more`: buttons its effects offer.
export function replyLine(
  { reply: r, q, ctx, notes }: HeldReply,
  touched: readonly Card[],
  more: readonly SayAction[],
) {
  const looked = !ctx.asked
    ? ''
    : ctx.tasks
      ? tasksLine(ctx.tasks)
      : ctx.used.length
        ? ''
        : ' I looked in your vault, but found no notes matching that in the folders you allowed.';
  const acts: Act[] = r.confirm
    ? [
        { label: `${r.confirm || 'Yes, make it'} ✦`, run: () => ask(q, true, ctx.sees) },
        { label: 'Not now', quiet: true, run: () => {} },
      ]
    : [];
  if (r.offerVault && !ctx.asked && aiGrants(session.board).length)
    acts.push({
      label: 'Search my vault ✦',
      cls: 'next',
      run: () => ask(q, false, { ...ctx.sees, vaults: aiGrants(session.board).map(g => g.vault) }),
    });
  acts.push(...repoActs(r), ...more);
  // A request that needs code, on a board that isn't a prototype: her offer of one, which waits for an answer. A reading's
  // own offer comes with the reading (vibeHeld.ts), so hers here would be a second card.
  const offer = session.board.kind === 'prototype' || r.vibe ? null : offerOf(r, ctx.sees.sel);
  if (offer) acts.push({ kind: 'offer', board: session.board.id, offer });
  // Her own next steps always show, and a guess from what she just made gives way to any other button. A reply that
  // starts a build on a prototype has none: hers come with her explanation once it's built.
  const builds = session.board.kind === 'prototype' && !!r.build?.request,
    own = builds ? [] : nextOf(r.next ?? []),
    next = own.length || builds ? own : acts.length ? [] : nextOf(guessNext(r, touched));
  for (const t of next) acts.push({ kind: 'next', text: t });
  // after the next steps, so a button that is not drawn yet doesn't make a guessed next step give way
  if (r.nameSketches?.length) acts.push({ kind: 'nameSketches', board: session.board.id, guesses: r.nameSketches });
  // the notes she named, or else every note she was given; pages only when she could have opened them
  const used = (notes.length ? notes : ctx.used).map(n => ({ vault: n.vaultId, rel: n.rel, title: n.title })),
    pages = ctx.web ? webPagesOf(r) : [];
  if (used.length || pages.length) acts.push({ kind: 'read', notes: used, pages });
  // last, so it isn't a button the guessed next steps give way to; a board that fitted has nothing to say
  const trimmed = ctx.use && leftWords(ctx.use).length ? ctx.use : null;
  if (trimmed) acts.push({ kind: 'context', use: trimmed });
  const said = (r.say && noEmoji(r.say)) || (touched.length ? `Done! I touched ${touched.length} cards.` : 'Done!');
  const lasting = next.length || used.length || pages.length || !!trimmed;
  return { text: said + looked, ms: r.confirm || offer ? 0 : lasting ? 16000 : 9000, acts };
}
