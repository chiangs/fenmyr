// What a process prototype's Simulate tab does with a number a person set when the preview is built again or another
// prototype is opened: one put back after it was kept follows its card again, before and after Keep these values, with Reset
// bringing back what was kept; one not kept yet is still there after a build; and one set in a prototype never reaches
// another that has a control of the same name. On the AI pilot ideas flow. (tests/processSimulateKept.ts has keeping.)
import assert from 'node:assert';
import fs from 'node:fs';
import { checks } from './support/checks.ts';
import { pilotCards } from './support/simCards.ts';
import { flowText, panelOf } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, page, tab, click, until, setBox, tweaksOf } = w;
const c = checks();
const { rowText, perWeek, keep, kept, youSet, notSet } = panelOf(w);
const VOLUME = 'How many come in';
const KEY = 'flow.volume.perWeek';
const reset = page.locator('.kb-reset');
const backButton = frame.getByRole('button', { name: `Put back ${VOLUME}` });

const opened = async () => {
  const board = await w.open(pilotsRaw(), 'AI pilot ideas', pilotCards());
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await perWeek.waitFor();
  return board;
};
const builtAgain = async (file: string, cardSays: number) => {
  const flow = pilotsRaw();
  assert.ok(flow.volume && typeof flow.volume === 'object');
  Object.assign(flow.volume, { perWeek: cardSays });
  fs.writeFileSync(file, flowText(flow));
  await w.rebuild('AI pilot ideas');
  await click(tab('Simulate'));
  await perWeek.waitFor();
};
const shows = (n: string) => until(async () => (await perWeek.inputValue()) === n, `${n} a week`);

try {
  await w.start();
  const board = await opened();

  await c.check('a kept number put back follows its card again, and Reset brings back what was kept', async () => {
    await setBox(perWeek, '4');
    await keep.click();
    await until(async () => KEY in tweaksOf(board.tweaks), 'four is kept');
    await click(backButton);
    await notSet(VOLUME);
    await shows('6');
    await until(async () => (await keep.count()) === 1, 'putting it back can be kept');
    await reset.click();
    await youSet(VOLUME);
    await shows('4');
    await until(async () => (await keep.count()) === 0, 'nothing is left to keep');
    await click(backButton);
    await notSet(VOLUME);
    await builtAgain(board.flowFile, 8);
    await shows('8');
    assert.ok(!(await rowText(VOLUME)).includes('You set this'), 'before it is kept, the card is followed');
    await keep.click();
    await until(async () => !(KEY in kept(board.tweaks)), 'Keep takes it out of the controls');
    await builtAgain(board.flowFile, 9);
    await shows('9');
    assert.strictEqual(await keep.count(), 0);
  });

  await c.check('a number set and not kept is still there after the preview is built again', async () => {
    await setBox(perWeek, '5');
    await youSet(VOLUME);
    await builtAgain(board.flowFile, 7);
    await shows('5');
    assert.match(await rowText(VOLUME), /You set this ?Was 7 ideas a week/);
    assert.strictEqual(await keep.count(), 1, 'and can still be kept');
    await reset.click();
    await shows('7');
    await notSet(VOLUME);
  });

  await c.check('a number set in one prototype never reaches another', async () => {
    await setBox(perWeek, '5');
    await keep.click();
    await until(async () => KEY in kept(board.tweaks), 'five is kept in the first');
    const other = await opened();
    await shows('6');
    await setBox(perWeek, '3');
    await keep.click();
    await until(async () => kept(other.tweaks)[KEY] === 3, 'three is kept in the second');
    await w.reopen(board.board, 'AI pilot ideas');
    await click(tab('Simulate'));
    await shows('5');
    assert.strictEqual(await keep.count(), 0, 'the first has nothing of the second to keep');
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
