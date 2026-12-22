// The AI pilot ideas board as the tests of a process's wait pills draw it: a lane (a section) for each team with its step and what
// it can take inside, the rest of the flow's cards beside them, what the pills should say of it from the engine's own runs, a way to
// open it and simulate it as a person does, and ways to size the window, set the view and point at a card.
import assert from 'node:assert';
import { waitFacts } from '../../src/kit/process/views/waitFacts.ts';
import type { Card } from '../../src/shared/model.ts';
import { readSimWaits, waitMarks } from '../../src/shared/simWaits.ts';
import { quiet } from './settled.ts';
import { note, section } from './simCards.ts';
import { pilotsRaw } from './simPilots.ts';
import type { simWorld } from './simWorld.ts';

export const LANES: [string, string, string, string][] = [
  ['triage-team', 'Triage team', 'triage-step', 'triage-load'],
  ['assessment-team', 'Assessment team', 'assessment-step', 'assessment-load'],
  ['security-team', 'Security', 'security-step', 'security-load'],
  ['legal-team', 'Legal', 'legal-step', 'legal-load'],
  ['governance-board', 'Governance board', 'board-step', 'board-meets'],
];
const REST = ['goal', 'intake', 'detail-step', 'approved-end', 'declined-end', 'triage-sent-back'];
export const cards: Card[] = [
  ...LANES.flatMap(([lane, name, step, load], i) => [
    { ...section(lane, name), x: 0, y: i * 260, w: 640, h: 220 },
    { ...note(step, step.replace(/-/g, ' ')), x: 40, y: i * 260 + 56 },
    { ...note(load, load.replace(/-/g, ' ')), x: 340, y: i * 260 + 56 },
  ]),
  ...REST.map((id, i) => ({ ...note(id, id.replace(/-/g, ' ')), x: 760, y: i * 200 })),
];

export function waitBoard(w: Awaited<ReturnType<typeof simWorld>>) {
  const { page } = w;
  // what the board should say, from the engine's own runs of the flow, read as Fenmyr reads what the frame sends
  const sent = readSimWaits(JSON.parse(JSON.stringify(waitFacts(w.given))));
  if (sent.kind === 'refused') assert.fail(sent.why);
  const expected = waitMarks(cards, sent.waits);
  const marks = page.locator('#cards .card > .wait-mark');

  const setView = (x: number, y: number, z: number) =>
    page.evaluate(
      async v => {
        Object.assign(window.__fenmyr.view, v);
        window.__fenmyr.applyView();
      },
      { x, y, z },
    );
  const setSize = async (width: number, height: number) => {
    await w.l.app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.width, s.height), {
      width,
      height,
    });
    await quiet(page, { motion: false });
  };
  // the pointer over the middle of a card
  async function pointAt(id: string) {
    const box = await page.locator(`[data-id="${id}"]`).boundingBox();
    assert.ok(box, `${id} is drawn`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await quiet(page, { motion: false });
  }
  // the board open in a window of 1500 px, with every panel tucked away so nothing lies over its cards, at 80%
  async function open() {
    const opened = await w.open(pilotsRaw(), 'AI pilot ideas', cards);
    await setSize(1500, 1100);
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    );
    await setView(40, 40, 0.8);
    await quiet(page);
    return opened;
  }
  // Simulate, and the waits on the board
  async function simulate() {
    await w.click(w.tab('Simulate'));
    await w.headline.waitFor({ timeout: 30000 });
    await w.busy.waitFor({ state: 'detached', timeout: 30000 });
    await w.until(async () => (await marks.count()) === expected.size, 'the waits are on the board');
  }
  return { expected, marks, setView, setSize, pointAt, open, simulate };
}
