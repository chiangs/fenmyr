import { guideDocs } from '../../shared/guides.ts';
import { isIgnored } from '../../shared/ignoreTag.ts';
import { lookGuide } from '../../shared/lookGuide.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import { readTokens, type Token, tokensCss, tokensJson } from '../../shared/tokens.ts';
import { endVibe, vibeChanges } from '../../shared/vibe.ts';
import { nearestEmptySpot } from '../canvas/emptySpot.ts';
import { placeInView } from '../canvas/handles.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { remember, save } from '../core/history.ts';
import { rememberedIds } from '../core/remembered.ts';
import { session } from '../core/state.ts';
import { mdToHTML } from '../docs/docText.ts';
import { docCard, ed, syncDoc } from '../docs/editor.ts';
import { showGuide } from '../docs/guideBand.ts';
import { card } from '../model/boards.ts';
import { chirp, reply } from '../myra/say.ts';
import { showWhatMyraMade } from '../myra/showMade.ts';
import { rootOf } from '../repo/codeFolder.ts';
import { settings } from '../settings/settings.ts';
import { designCard } from './welcome.ts';

// "Keep the look": after a vibe build Myra offers to write what it took from the board's mood onto the board, as the design
// card's guide and a Design tokens card with the values read back from the prototype's CSS. Every card this writes is an
// ordinary doc card, which people edit, move or delete like any other.

/** The title of the card that holds the tokens. It has no role, so the build isn't sent it as one more guide. */
const TOKENS_TITLE = 'Design tokens';

// The boards she has offered it on, kept on this computer and not in the board file, so a restart doesn't offer it again and
// a board that is copied or synced doesn't carry it. '*' stands for every board, which tests use to keep her quiet.
const told = rememberedIds('fenmyr:lookOffered', 500);
const EVERY_BOARD = '*';

const OFFER =
  'Happy with how it looks? I can keep it as a design guide and tokens on the board, so later builds follow it.';
const NO_VIBE = 'I have no vibe build here to keep the look of.';
// said when the board's only Design cards are tagged #ignore: writing into one would leave the guide out of every build
const NEW_DESIGN = 'I made a new Design card for it, since a Design card tagged #ignore is left out of builds.';
// beside the card it goes with
const GAP = 60;

const hasWords = (c: CardOf<'doc'>) => (c.body ?? '').trim() !== '';
const isTokensCard = (c: Card): c is CardOf<'doc'> => c.type === 'doc' && c.title === TOKENS_TITLE && !c.role;
const noun = (n: number) => `${n} value${n === 1 ? '' : 's'}`;

// every .css file of the prototype in path order, as one text; a file the host can't read is left out
async function cssOf(root: string, dir: string) {
  const files = (await Fenmyr.protoFiles({ root, dir }).catch((): string[] => []))
    .filter(f => /\.css$/i.test(f))
    .sort();
  const texts = await Promise.all(files.map(file => Fenmyr.protoRead({ root, dir, file }).catch(() => '')));
  return texts.join('\n');
}

const tokensBody = (tokens: readonly Token[]) => {
  const css = tokensCss(tokens).trimEnd(),
    json = tokensJson(tokens);
  return `The values this prototype’s CSS holds, as CSS variables and as design tokens JSON.\n\n\`\`\`css\n${css}\n\`\`\`\n\n\`\`\`json\n${json}\n\`\`\``;
};

// A new card goes in the free place nearest the right of its partner, or the left when it is the partner that is new.
function beside(partner: Card, c: Card, side: 1 | -1) {
  const others = session.board.cards.filter(x => x !== c),
    centre = {
      x: side > 0 ? partner.x + partner.w + GAP + c.w / 2 : partner.x - GAP - c.w / 2,
      y: partner.y + c.h / 2,
    },
    spot = nearestEmptySpot(c, centre, others);
  c.x = spot.x;
  c.y = spot.y;
}

// Writes the guide and the tokens as one change, so one Undo takes both back, and ends the vibe so later builds follow the
// guide. Undo leaves the vibe ended, since it puts back cards and not the chat. The open doc is the one a person may be typing
// in, so what they typed first goes to its card and the editor is given the new words after. Returns the cards it wrote.
function write(guide: string, tokens: readonly Token[]) {
  const board = session.board,
    kept = guideDocs(board.cards, 'design')[0],
    old = tokens.length ? board.cards.find(isTokensCard) : undefined;
  if (docCard) syncDoc();
  remember();

  const design = kept ?? designCard(0, 0);
  design.body = guide;
  delete design.doc;
  design.ignoreRepo = true;
  const holder = tokens.length ? (old ?? card('doc', { title: TOKENS_TITLE, w: design.w })) : undefined;
  if (holder) {
    holder.body = tokensBody(tokens);
    delete holder.doc;
  }
  const shown = holder ? [design, holder] : [design],
    made = shown.filter(c => c !== kept && c !== old);
  board.cards.push(...made);
  if (holder && made.length === 2) {
    holder.x = design.x + design.w + GAP;
    holder.y = design.y;
  } else if (holder && !old) beside(design, holder, 1);
  else if (holder && !kept) beside(holder, design, -1);
  for (const c of shown) renderCard(c, made.includes(c));
  // with no card of the pair already on the board to sit beside, the new ones go where there is room in view
  if (made.length === 2 || (!holder && !kept)) placeInView(made);

  const open = shown.find(c => c === docCard);
  if (open && ed) {
    ed.commands.setContent(mdToHTML(open.body), { emitUpdate: false });
    showGuide(open);
  }
  endVibe(board.chat ?? []);
  save();
  return shown;
}

/** Writes the open prototype's look onto its board: the design card's guide and a Design tokens card, from the vibe its
 *  builds were made from and the CSS in its folder. The design card is added when there is none. When it already has words
 *  she asks first and writes nothing until Replace, which calls this again with `replacing`. `board` is the board the offer
 *  was made on, which may have been closed since. */
async function keepLook(board: string, replacing = false) {
  const b = session.board;
  if (b?.id !== board || b.kind !== 'prototype') return;
  const look = vibeChanges(b.chat ?? []);
  if (!look) return void reply(NO_VIBE, 6000);

  const root = rootOf(b),
    css = root ? await cssOf(root, b.proto.dir) : '';
  // the person may have gone to another board while the files were read
  if (session.board?.id !== board) return;
  const tokens = readTokens(css),
    guide = lookGuide({ ...look, tokens }),
    design = guideDocs(b.cards, 'design')[0];
  if (design && hasWords(design) && !replacing) {
    return void reply('This prototype’s design already has words in it. Shall I replace them with this guide?', 0, [
      { label: 'Replace', cls: 'next', run: () => void keepLook(board, true) },
      { label: 'Not now', quiet: true, run: () => {} },
    ]);
  }

  // the guide goes in a card of its own, not into one a build leaves out
  const leftOut = !design && b.cards.some(c => c.type === 'doc' && c.role === 'design' && isIgnored(c)),
    shown = write(guide, tokens),
    ids = shown.map(c => c.id),
    held = b.cards.some(isTokensCard),
    values = tokens.length
      ? `, and ${TOKENS_TITLE} has ${noun(tokens.length)}`
      : `. I found no values in the code, so ${held ? `${TOKENS_TITLE} stays as it was` : 'there’s no tokens card'}`,
    why = leftOut ? ` ${NEW_DESIGN}` : '';
  reply(`Kept the look ✦ This prototype’s design now holds the guide${values}.${why}`, 12000, [
    {
      label: 'Show me',
      cls: 'next',
      stays: true,
      run: () => {
        selectOnly(ids);
        showWhatMyraMade(shown);
      },
    },
  ]);
}

/** Myra's offer to keep the look, with Keep the look and Not now. After a build it is made for a vibe build, once for a
 *  board on this computer, and not while she is quiet, so it waits for a time she can say it. `asked`: the person asked for it
 *  in words, so it is an answer: it comes again, and a quiet Myra says it too, also for a look already kept, which is written
 *  again from the CSS as it is now. With no vibe build to keep it says so. */
export function offerLook(asked: boolean) {
  const b = session.board;
  if (b?.kind !== 'prototype') return;
  if (!vibeChanges(b.chat ?? [])) {
    if (asked) reply(NO_VIBE, 6000);
    return;
  }
  if (!asked) {
    if (told.has(b.id) || told.has(EVERY_BOARD) || settings.chat === 'quiet') return;
    told.add(b.id);
  }
  const id = b.id;
  (asked ? reply : chirp)(OFFER, 12000, [
    { label: 'Keep the look', cls: 'next', run: () => void keepLook(id) },
    { label: 'Not now', quiet: true, run: () => {} },
  ]);
}
