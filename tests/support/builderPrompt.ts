// What a build tells the builder of a board, with no window or host: the page's brief of each card it sends, fitted to a
// window that holds them all, in the prompt the builder reads. The tests of what a build sends of the wires share it.
import assert from 'node:assert';
import { fitBuild } from '../../src/host/buildFit.ts';
import { buildPrototype } from '../../src/host/buildPrompt.ts';
import { guidesOf } from '../../src/shared/guides.ts';
import { type Card, isRecord, parseBoard, type Wire } from '../../src/shared/model.ts';
import { storedBoard } from '../../src/shared/stored.ts';
import { buildBriefs } from '../../src/web/proto/brief.ts';

const WINDOW = 1_000_000;

/** The prompt a build of `board` sends, for the cards in `sel` (none: all of them). The board is saved and read back as
 *  the page does, so the build sees it as the open board. */
export function promptFor(board: { id: string; cards: Card[]; wires: Wire[] }, sel: string[] = []) {
  const read = parseBoard(JSON.parse(JSON.stringify(storedBoard({ ...board, name: 'Checkout', tray: [] }))));
  assert(read, 'the board is read back');
  const opened = { cards: read.cards ?? [], wires: read.wires ?? [] },
    { briefs } = buildBriefs(opened, new Set(sel), false),
    fit = fitBuild(
      {
        request: 'Build the checkout.',
        purpose: '',
        device: '',
        errors: '',
        design: '',
        myra: '',
        guides: guidesOf(opened.cards),
        vibe: false,
        cards: briefs,
        pictures: [],
        unseen: [],
        tooBig: [],
        over: [],
      },
      WINDOW,
    );
  return buildPrototype({
    request: fit.request,
    stack: 'react',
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
    vibe: fit.vibe,
    packages: '',
    pictures: '',
  });
}

/** The cards of a build's prompt, by id, with the wires each lists, and the words that say what the list means. */
export function cardsOf(prompt: string) {
  const found = /\nTHE CARDS ON THE BOARD \(([^\n]*)\):\n([\s\S]*?)\n\nPICTURES OF THEM/.exec(prompt);
  assert(found, 'the prompt has its cards');
  const [, words = '', list = ''] = found;
  const sent: unknown = JSON.parse(list);
  assert(Array.isArray(sent), 'the cards are a list');
  return {
    words,
    list,
    wires: new Map(sent.flatMap(c => (isRecord(c) ? [[String(c.id), c.wires] as const] : []))),
  };
}
