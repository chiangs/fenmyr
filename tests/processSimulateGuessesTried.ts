// A process prototype's Simulate tab with a change being tried, on the AI pilot ideas flow: the guesses that could change the
// result are still those of the process as it is now, which is what the board says, and the list says so; they are tried once
// the columns are ready, also for a number that was never run before the change; and the button that puts them on the board can
// be pressed. With the change undone the tab is as it was.
import assert from 'node:assert';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, jointLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { changesPage } from './support/simChangesPage.ts';
import { need, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, texts, tab, click, until, assumes, control, pilots } = w;
const c = checks();
const { panel, settled, tryLegal } = changesPage(w);

const LIST = frame.getByRole('list', { name: 'Guesses that could change the result' });
const AS_IT_IS = assumes.getByText('For the process as it is now, without the changes.');
const button = frame.getByRole('button', { name: 'Put the guesses on the board' });

// what the list should say of each guess with `perWeek` coming in and no change made, worked out once for each number, as
// trying the guesses takes a while
const lines = new Map<number, string[]>();
const linesAt = (perWeek: number): string[] => {
  const known = lines.get(perWeek);
  if (known) return known;
  const flow = { ...pilots, volume: { ...need(pilots.volume), perWeek } };
  const { effects, together } = need(guessAll(need(doneAll(flow))));
  const said = [
    ...effects.filter(e => e.matters).map(e => effectLine(flow, e) ?? ''),
    ...together.filter(j => j.matters).map(j => jointLine(flow, j)),
  ];
  lines.set(perWeek, said);
  return said;
};
// the words are waited for, since the list and the button of the number before can still be on the page for a moment
const saysLines = (perWeek: number, why: string) =>
  until(
    async () => (await texts(LIST.locator('> li > span:last-child'))).join('\n') === linesAt(perWeek).join('\n'),
    why,
    180000,
  );

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await w.expectPage(w.given, 'nothing tried');

  await c.check('with a change being tried the list is of the process as it is now, and says so', async () => {
    await saysLines(6, 'the guesses are tried');
    assert.strictEqual(await AS_IT_IS.count(), 0, 'there is only one process to speak of');
    await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
    await tryLegal();
    await settled();
    await AS_IT_IS.waitFor();
    await saysLines(6, 'what each would do is what it was');
    assert.ok(await button.isEnabled());
  });

  await c.check('a number not run before the change has its guesses tried beside the columns', async () => {
    assert.notDeepStrictEqual(linesAt(5), linesAt(6), 'so the words tell the two apart');
    await control({ 'flow.volume.perWeek': 5 });
    await saysLines(5, 'the guesses are tried beside the columns');
    assert.ok(await button.isEnabled(), 'and can be put on the board');
    await w.shot('guesses-tried-1100');
  });

  await c.check('with the change undone the tab is as it was', async () => {
    await control({ 'flow.volume.perWeek': 6 });
    await click(panel.getByRole('button', { name: /^Undo/ }));
    await w.expectPage(w.given, 'the change undone');
    assert.strictEqual(await AS_IT_IS.count(), 0);
  });

  c.done();
  console.log('PROCESS SIMULATE GUESSES TRIED OK');
} finally {
  await w.close();
}
