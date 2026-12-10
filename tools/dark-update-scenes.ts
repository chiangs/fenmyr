// The scenes of tools/dark-scenes.ts that show an update waiting: Settings, About with the update found, then the update
// bar over the board, first asking about automatic updates, then with its Update now, and hidden again after.
import type { Scene } from './dark-scenes.ts';

// an update as the host answers one for a preview build, which asks about automatic updates every time (the host sends a
// preview as a release, as src/host/update.ts check() does: only a release can be put in on quit)
const UPDATE = {
  release: true,
  behind: 1,
  since: '1.0.0',
  latest: 'v1.1.0',
  notes: ['A line of what is new'],
  preview: true,
};

export const UPDATE_SCENES: Scene[] = [
  {
    name: 'settings about',
    run: async page => {
      await page.evaluate(update => {
        Reflect.set(Fenmyr, 'updateCheck', async () => update);
      }, UPDATE);
      await page.locator('#setTabs [data-tab="about"]').click({ timeout: 1500 });
      await page.locator('#suCheck').click({ timeout: 1500 });
      await page.waitForSelector('#suGo:not([hidden])', { timeout: 8000 });
    },
  },
  {
    name: 'update bar ask',
    run: async page => {
      await page.locator('#setClose').click({ timeout: 1500 });
      await page.waitForSelector('#upBar:not([hidden]) #ubYes:not([hidden])', { timeout: 8000 });
    },
  },
  {
    name: 'update bar',
    run: async page => {
      await page.locator('#ubNo').click({ timeout: 1500 });
      await page.waitForSelector('#upBar:not([hidden]) #ubGo:not([hidden])', { timeout: 8000 });
    },
    done: page => page.locator('#ubX').click({ timeout: 1500 }),
  },
];
