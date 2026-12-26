// Keep the look on a board whose design card already has words. Myra asks first, with Replace and Not now, and nothing is
// written until Replace; Not now leaves the board as it was; Replace writes the guide over the words and turns on Ignore
// the repo's, and one Undo gives the words back. A second Keep the look, once the CSS has changed, replaces the Design
// tokens card and adds no second one, and the doc viewer shows its CSS and JSON as code blocks. Her replies are stand-ins,
// and the builds are records in a temp repo's chat.
import assert from 'node:assert';
import fs from 'node:fs';
import { overlaps } from './support/guides.ts';
import { launch } from './support/launch.ts';
import {
  ASK,
  chatOf,
  colour,
  guideOf,
  KEPT,
  lookKit,
  MORE,
  OWN,
  ownDesign,
  record,
  STYLES,
  TOKENS,
  words,
} from './support/lookKit.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-keep-look-replace-');
const l = await launch({ claude: true });
const { page } = l;
const kit = lookKit(l, repo);
const { cardsOf, docs, designs, open, happy, said, heard, tap, under, undo } = kit;
const WROTE = `${KEPT}, and ${TOKENS} has 7 values.`;
const NEW_DESIGN = 'I made a new Design card for it, since a Design card tagged #ignore is left out of builds.';

try {
  await kit.boards([
    {
      id: 'has',
      name: 'Has design',
      cards: [colour, ownDesign],
      chat: chatOf(record('has', 'b1', 'landing page', words), record('has', 'b2', 'make it warmer', words)),
      css: true,
    },
    {
      id: 'ig',
      name: 'Ignored design',
      cards: [colour, { ...ownDesign, tags: ['Ignore'] }],
      chat: chatOf(record('ig', 'b1', 'landing page', words)),
      css: true,
    },
  ]);
  await open('has');

  // a design card with words is asked about first, and Not now leaves everything as it was
  await happy('Glad you like it.');
  await tap('Keep the look');
  await said(ASK);
  await still(page);
  assert.deepStrictEqual(await under(ASK), ['Replace', 'Not now'], 'she asks first, with Replace and Not now');
  const asked = await cardsOf();
  assert.strictEqual((await docs(TOKENS)).length, 0, 'no tokens card before Replace');
  assert.deepStrictEqual(
    (await designs()).map(c => [c.body, c.ignoreRepo]),
    [[OWN, undefined]],
    'the design card is untouched before Replace',
  );
  await tap('Not now');
  await still(page);
  assert.deepStrictEqual(await cardsOf(), asked, 'Not now leaves the board as it was');
  assert.deepStrictEqual(await under(ASK), [], 'and takes her buttons away');

  // Replace writes the guide over the words, and one Undo gives them back
  await happy('Glad you like it.');
  await tap('Keep the look');
  await heard(ASK);
  await tap('Replace');
  await heard(WROTE);
  await still(page);
  const [replaced] = await designs();
  assert.strictEqual(replaced?.id, 'own', 'the card that had the words is the one written');
  assert.strictEqual(replaced?.body, guideOf(['make it warmer'], STYLES + MORE), 'it holds the guide');
  assert.strictEqual(replaced?.ignoreRepo, true, 'and ignores the repo’s design');
  const [kept] = await docs(TOKENS);
  assert.strictEqual((await docs(TOKENS)).length, 1, 'with a tokens card');
  assert.deepStrictEqual(overlaps(await cardsOf()), [], 'clear of the others');
  assert((kept?.x ?? 0) >= replaced.x + replaced.w, 'beside the design card');
  await undo();
  assert.deepStrictEqual(
    (await designs()).map(c => [c.body, c.ignoreRepo]),
    [[OWN, undefined]],
    'one Undo gives the design card its words and the repo’s design back',
  );
  assert.strictEqual((await docs(TOKENS)).length, 0, 'and takes the tokens card away');

  // run twice: the CSS changes, and a second Keep the look replaces the tokens card, not adds another
  await happy('Glad you like it.');
  await tap('Keep the look');
  await heard(ASK);
  await tap('Replace');
  // her line from the first run is still in the chat, so the tokens card is what says this run's Replace is written
  await page.waitForFunction(
    t => window.__fenmyr.curBoard()?.cards.some(c => c.type === 'doc' && c.title === t && !c.role),
    TOKENS,
  );
  // It failed once in CI with no card here although the wait above had seen one, and the card there at the end. What the
  // board held at this moment is in the message, so the next one says what took it away.
  const [before, ...more] = await docs(TOKENS);
  assert.ok(
    before && !more.length,
    `one Design tokens card once this run's Replace has written it, and the board is ${await page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      return JSON.stringify({
        id: b?.id,
        cards: b?.cards.map(c => [
          c.type,
          c.id,
          'title' in c ? c.title : '',
          'role' in c ? c.role : '',
          'body' in c && !!c.body,
        ]),
      });
    })}`,
  );
  kit.write(kit.dirs.has ?? '', 'src/styles.css', STYLES.replace('#c8553d', '#112233'));
  await happy('Glad you like it still.');
  await tap('Keep the look');
  // she asked before, so it is this run's Replace button that says she is asking
  await page.locator('#mcList .m-acts button', { hasText: /^Replace$/ }).waitFor();
  assert.strictEqual((await docs(TOKENS))[0]?.body, before?.body, 'the second run writes nothing before Replace');
  await tap('Replace');
  await page.waitForFunction(() =>
    window.__fenmyr
      .curBoard()
      .cards.some(c => c.type === 'doc' && c.body?.includes('#112233') && c.title === 'Design tokens'),
  );
  await still(page);
  const [after] = await docs(TOKENS);
  assert(after, 'the Design tokens card is there');
  assert.strictEqual((await docs(TOKENS)).length, 1, 'still one Design tokens card');
  assert.strictEqual(after.id, before?.id, 'the card that was there, with its new words');
  assert(after.body?.includes('--color-accent: #112233;'), 'it holds the new value');
  assert(!after.body?.includes('#c8553d'), 'and not the old');
  assert.strictEqual((await designs()).length, 1, 'and there is still one design card');
  assert((await designs())[0]?.body?.includes('`--color-accent` #112233'), 'which holds it too');

  // the doc viewer shows the tokens as code blocks
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), after.id);
  await still(page);
  // in a prototype's narrow board column the bar tucks Open into ···, so the press goes through it there
  const button = page.locator('#selbar [data-sb="open"]');
  if (!(await button.isVisible())) await page.click('#selbar [data-pop="more"]');
  await button.click();
  await page.waitForSelector('#docview.on');
  await still(page);
  assert.deepStrictEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('#dvBody pre code')].map(c => c.textContent?.split('\n').slice(0, 2).join('\n')),
    ),
    [':root {\n  --color-background: #f4efe6;', '{\n  "color": {'],
    'opened, the card shows its CSS and its JSON as code blocks',
  );
  await page.click('#dvBack');
  await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('on'));

  // a Design card tagged #ignore is no part of the board's design, so the guide goes in a card of its own, she says why,
  // and the tagged card keeps its words
  await open('ig');
  await happy('Glad you like it.');
  await tap('Keep the look');
  await heard(`${WROTE} ${NEW_DESIGN}`);
  await still(page);
  const both = await designs();
  assert.strictEqual(both.length, 2, 'the tagged card and a new one');
  const mine = both.find(c => c.id === 'own');
  assert.deepStrictEqual([mine?.body, mine?.tags], [OWN, ['Ignore']], 'the tagged card is as it was');
  const fresh = both.find(c => c.id !== 'own');
  assert.strictEqual(fresh?.body, guideOf([], STYLES + MORE), 'which holds the guide');
  assert.strictEqual(fresh?.ignoreRepo, true, 'and ignores the repo’s design');
  assert.deepStrictEqual(overlaps(await cardsOf()), [], 'clear of the others');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('keepLookReplace: ok');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
