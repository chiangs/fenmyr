import { still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';
import { claudeStandIn } from './visual-proto.ts';

// The New prototype dialog, then with A process chosen: its Code row put away and its note about a process. A checkout
// from before the choice has no What row, so it shows the dialog as it was, and the second state is the same screen.
// A new prototype needs Claude Code found, so the group starts with the stand-in.
const dialog: Step = async page => {
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  await page.waitForSelector('#npName');
  await still(page);
};

const chooseProcess: Step = async page => {
  const choice = page.locator('#npWhat [data-v="process"]');
  if (await choice.count()) await choice.click();
  await page.mouse.move(1, 1);
  await still(page);
};

export const PROCESS_GROUPS: Record<string, Group> = {
  'new-prototype': {
    proto: true,
    claude: claudeStandIn,
    states: [
      ['screens', dialog],
      ['process', chooseProcess],
    ],
  },
};
