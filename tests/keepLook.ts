// Keep the look. When the person says they're happy with a vibe build, Myra offers to keep its look, and Keep the look
// writes the board's Design card from her reading and the prototype's CSS (the values exactly as the CSS has them, the
// repo's design set aside) with a Design tokens card holding the CSS and the JSON, as one Undo step, and ends the vibe. A
// prototype with no tokens gets the guide alone, and a board whose newest build was an ordinary one is told it has no vibe
// to keep. Asking before replacing words and running it twice are in keepLookReplace.ts. Her replies are stand-ins, and
// the builds are records in a temp repo's chat.
import assert from 'node:assert';
import fs from 'node:fs';
import type { ChatMsg } from '../src/shared/chat.ts';
import { vibeNow } from '../src/shared/vibe.ts';
import { overlaps, roleDocs } from './support/guides.ts';
import { launch } from './support/launch.ts';
import {
  BLOCK,
  chatOf,
  colour,
  guideOf,
  jsonOf,
  KEPT,
  lookKit,
  MORE,
  NO_VIBE,
  OFFER,
  record,
  STYLES,
  TOKENS,
  words,
} from './support/lookKit.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-keep-look-');
const l = await launch({ claude: true });
const { page } = l;
const kit = lookKit(l, repo);
const { lines, cardsOf, docs, open, happy, said, heard, tap, under, undo } = kit;

try {
  await kit.boards([
    {
      id: 'pb',
      name: 'Landing',
      cards: [colour],
      chat: chatOf(record('pb', 'b1', 'landing page', words), record('pb', 'b2', 'make it warmer', words)),
      css: true,
    },
    { id: 'bare', name: 'Bare', cards: [colour], chat: chatOf(record('bare', 'b1', 'landing page', words)) },
    {
      id: 'plain',
      name: 'Plain',
      cards: [colour],
      // the vibe build was followed by an ordinary one, so no vibe is what the look came from
      chat: chatOf(record('plain', 'b1', 'landing page', words), record('plain', 'b2', 'follow the design')),
    },
  ]);

  // 1. a board whose newest build was an ordinary one has no vibe to keep: she says so, with no offer and no change
  await open('plain');
  await happy('Glad you like it.');
  await said(NO_VIBE);
  await still(page);
  assert.deepStrictEqual(await under(NO_VIBE), [], 'no offer under it');
  assert.strictEqual((await cardsOf()).length, 1, 'and nothing was added');

  // 2. asked in words, she says her line and the offer comes under it, Keep the look and Not now
  await open('pb');
  const mark = (await lines()).length;
  await happy('Glad you like it.');
  await said(OFFER);
  const first = (await lines()).slice(mark);
  assert.deepStrictEqual(
    first.map(m => [m.who, m.text]),
    [
      ['myra', 'Glad you like it.'],
      ['myra', OFFER],
    ],
    'her line, then the offer',
  );
  assert.deepStrictEqual(first[1]?.acts, ['Keep the look', 'Not now'], 'with its two buttons');
  assert.strictEqual((await cardsOf()).length, 1, 'nothing is written until Keep the look');

  // Not now writes nothing, and asking again in words makes the offer again
  await tap('Not now');
  await still(page);
  assert.strictEqual((await cardsOf()).length, 1, 'Not now writes nothing');
  assert.deepStrictEqual(await under(OFFER), [], 'and takes the buttons away');
  await happy('Glad you do.');
  await heard('Glad you do.');

  // 3. Keep the look: the design card from the guide with the CSS's exact values, and a tokens card beside it
  await tap('Keep the look');
  await heard(`${KEPT}, and ${TOKENS} has 7 values.`);
  await still(page);
  const cards = await cardsOf();
  const design = roleDocs(cards);
  assert.strictEqual(design.length, 1, 'one design card, added since there was none');
  const [guide] = design;
  assert.strictEqual(guide?.role, 'design');
  assert.strictEqual(guide?.title, 'This prototype’s design', 'made the way a new prototype’s design card is');
  assert.strictEqual(guide?.ignoreRepo, true, 'it ignores the repo’s design');
  assert.strictEqual(guide?.body, guideOf(['make it warmer'], STYLES + MORE), 'its body is the guide');
  for (const part of [
    '`--color-background` #f4efe6',
    '`--color-accent` #c8553d (from Rust card)',
    '`--font-heading` "Fraunces", serif',
    '`--radius-card` 1.25rem',
    '`--duration-slow` 600ms',
    '`--spacing-4` 1rem',
    'Since then: make it warmer',
    'The look the prototype took from the vibe "landing page"',
  ])
    assert(guide?.body?.includes(part), `the guide holds ${part}`);
  assert(!guide?.body?.includes('#14110f'), 'and not the dark-mode override');
  const tokens = await docs(TOKENS);
  assert.strictEqual(tokens.length, 1, 'one Design tokens card');
  const [t] = tokens;
  assert.strictEqual(t?.role, undefined, 'with no role, so a build is not sent it as a guide');
  assert(t?.body?.includes(`\`\`\`css\n${BLOCK}\n\`\`\``), 'its CSS is the prototype’s values exactly');
  const json = jsonOf(t?.body);
  assert.deepStrictEqual(
    [json.color.accent, json.font.heading, json.spacing['4'], json.duration.slow],
    [
      { $type: 'color', $value: '#c8553d' },
      { $type: 'fontFamily', $value: ['Fraunces', 'serif'] },
      { $type: 'dimension', $value: '1rem' },
      { $type: 'duration', $value: '600ms' },
    ],
    'and its JSON has them in the design tokens format',
  );
  assert.deepStrictEqual(overlaps(cards), [], 'the new cards are clear of the others');
  assert(guide && t && t.x >= guide.x + guide.w, 'the tokens card sits beside the design card');
  assert.deepStrictEqual(
    cards.map(c => c.type),
    ['colour', 'doc', 'doc'],
    'those two cards are all it added',
  );

  // her line has Show me, which selects and shows both
  assert.deepStrictEqual(await under(KEPT), ['Show me'], 'her line has Show me');
  await tap('Show me');
  assert.deepStrictEqual(
    await page.evaluate(() => window.__fenmyr.sel.toSorted()),
    [guide?.id, t?.id].toSorted(),
    'it selects both cards',
  );
  const chatNow = (): Promise<ChatMsg[]> => page.evaluate(() => window.__fenmyr.curBoard()?.chat ?? []);
  assert.strictEqual(
    vibeNow(await chatNow()),
    null,
    'keeping the look ends the vibe, so later builds follow the guide',
  );

  // one Undo takes both away
  await undo();
  assert.deepStrictEqual(
    (await cardsOf()).map(c => c.id),
    ['c'],
    'one Undo removes the design card and the tokens card together',
  );
  assert.strictEqual(
    vibeNow(await chatNow()),
    null,
    'and leaves the vibe ended, since it puts back cards and not the chat',
  );

  // 4. a prototype whose CSS holds no tokens gets the guide alone, with a line that says so
  await open('bare');
  await happy('Glad you like it.');
  await tap('Keep the look');
  await heard(`${KEPT}. I found no values in the code, so there’s no tokens card.`);
  await still(page);
  const [lone] = await kit.designs();
  assert.strictEqual(lone?.body, guideOf([], ''), 'the design card holds the guide, written from her words');
  assert.strictEqual(lone?.ignoreRepo, true);
  assert.strictEqual((await docs(TOKENS)).length, 0, 'and no tokens card is added');
  assert.deepStrictEqual(overlaps(await cardsOf()), [], 'the new design card is clear of the card that was there');
  assert.deepStrictEqual(await under(KEPT), ['Show me']);

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('keepLook: ok');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
