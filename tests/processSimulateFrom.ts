// A process prototype's Simulate tab says which card each number came from, by what the board calls the card: a note by its
// title, a section as "the ... section", a card with no words as a card on the board and one that is not there as no longer on
// the board. A name changed or a card taken off the board while the preview is open is followed, only the cards the flow names
// are sent, and a flow that is run outside Fenmyr says what it did before. On the AI pilot ideas flow at 1100 px.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { note, section } from './support/simCards.ts';
import { part, personOf, pilotsRaw } from './support/simPilots.ts';
import { simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, tab, click, until, assumes } = w;
const c = checks();

const rows = assumes.locator('ul[aria-label="Numbers"] > li');
const where = (label: string) => rows.filter({ hasText: new RegExp(`^${label}`) });
const said = async (label: string) => (await text(where(label))).replace(label, '').trim();
const fromOf = async (label: string) => (await said(label)).match(/From .*?(?= Take away the limit| Put back|$)/)?.[0];
const wait = (label: string, words: string) =>
  until(async () => (await fromOf(label)) === words, `${label} does not say ${words}`);

// Legal's limit comes from a section, to see how one is called
const flow = pilotsRaw();
part(personOf(flow, 'legal'), 'handles').cards = ['legal-team'];

try {
  await w.start();
  // on the board: the intake note with a title, the Triage team's load with a body only, nothing of the Security load, a section
  // for Legal, and a note the flow does not name
  await w.open(flow, 'AI pilot ideas', [
    note('intake', 'Ideas come in'),
    note('triage-load'),
    section('legal-team', 'Legal'),
    note('governance-board', 'Governance'),
    note('not-in-the-flow', 'Secret plans'),
  ]);
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await assumes.waitFor();

  await c.check('a number is said to come from the card by the name the board gives it', async () => {
    await wait('How many come in', 'From “Ideas come in”');
    await wait('Legal', 'From the Legal section');
    await wait('Triage team', 'From a card on the board');
    await wait('Security', 'From a card no longer on the board');
    await w.shot('from-1100');
  });

  await c.check('only the cards the flow names are sent to the preview', async () => {
    assert.ok(!(await text(frame.locator('body'))).includes('Secret plans'));
  });

  await c.check('a name changed on the board, with the preview open, is followed', async () => {
    await page.evaluate(() =>
      window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
        const card = b.cards.find(x => x.id === 'intake');
        if (card?.type === 'note') card.title = 'Where ideas start';
        return true;
      }),
    );
    await wait('How many come in', 'From “Where ideas start”');
    await page.evaluate(() =>
      window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
        const card = b.cards.find(x => x.id === 'legal-team');
        if (card?.type === 'section') card.name = 'Legal review';
        return true;
      }),
    );
    await wait('Legal', 'From the Legal review section');
  });

  await c.check('a card taken off the board is said to be gone, and one put back is named again', async () => {
    await page.evaluate(() =>
      window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
        b.cards = b.cards.filter(x => x.id !== 'intake');
        return true;
      }),
    );
    await wait('How many come in', 'From a card no longer on the board');
    await page.evaluate(() =>
      window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
        b.cards.push({ id: 'intake', type: 'note', x: 0, y: 0, w: 200, h: 100, title: 'Ideas come in' });
        return true;
      }),
    );
    await wait('How many come in', 'From “Ideas come in”');
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
