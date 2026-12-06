import type { Board } from '../tests/support/launch.ts';
import { memoRecording } from '../tests/support/recordKit.ts';
import { still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// A board with a voice memo that is recording, and the question that opening another board then asks. The board is in
// format 1, like the fixtures, so the base reads it as it does the others. The base has no such question: it opens the
// other board at once, so these states differ from it and are listed in tools/visual-expected.json.
const recording = (): Board => ({
  id: 'rec',
  name: 'Interview notes',
  cards: [
    { id: 'memo', type: 'audio', x: 0, y: 0, w: 290, h: 150, r: 0, color: 'white', title: 'Voice memo', ready: true },
  ],
});

const askToLeave: Step = async page => {
  await page.evaluate(async () => {
    await Fenmyr.save({ id: 'other', name: 'Fieldwork', cards: [], wires: [], tray: [], trayWires: [], palette: [] });
    await window.__fenmyr.refreshBoards();
  });
  // the board was fitted at the width it opened at, and a phone's window is narrower than that
  await page.evaluate(() => window.__fenmyr.fit(window.__fenmyr.curBoard()?.cards ?? []));
  await still(page);
  // a click that reaches the card as a press on its button does, whichever way the window is wide enough to show it
  await page.evaluate(() =>
    document
      .querySelector('#cards [data-id="memo"] [data-act="memo-start"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
  );
  await memoRecording(page, 'memo');
  // its clock runs on, so the same state would never be the same twice
  await page.addStyleTag({ content: '.memo-time { visibility: hidden !important; }' });
  await page.evaluate(() => void window.__fenmyr.openBoard('other'));
  // the base opens the other board with no question
  await page.waitForFunction(() => !!document.getElementById('recLeave') || window.__fenmyr.curBoard()?.id === 'other');
  await still(page);
};

const group = (more: Partial<Group> = {}): Group => ({
  board: recording,
  flags: ['--use-fake-device-for-media-stream'],
  states: [['dialog', askToLeave]],
  ...more,
});

export const RECORDING_GROUPS: Record<string, Group> = {
  'recording-leave': group(),
  'recording-leave-dark': group({ settings: { theme: 'dark' } }),
  'recording-leave-phone': group({ phone: true }),
};
