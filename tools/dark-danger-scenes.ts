// The scenes of tools/dark-scenes.ts that show the confirm step of a delete, which buttonHover holds to the danger role (#632):
// a board's row menu asking "Delete it?", and Settings, Connections with its Disconnect button asking again.
import type { Scene } from './dark-scenes.ts';

export const ROW_DELETE_SCENES: Scene[] = [
  {
    name: 'row delete',
    run: async page => {
      await page.locator('.board-row').first().click({ button: 'right' });
      await page.locator('.row-menu [data-m="del"]').click({ timeout: 1500 });
      await page.waitForSelector('.row-menu .danger.solid', { timeout: 8000 });
    },
    done: async page => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('.row-menu', { state: 'detached', timeout: 8000 });
    },
  },
];

// the button asks for a second click and takes it back after 3 s, which a scene that waits to be measured can't leave to a
// timer, so it is put in the asking state by hand and out of it again after, and scrolled to
export const VAULT_SURE_SCENES: Scene[] = [
  {
    name: 'settings vault sure',
    run: page =>
      page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('[data-vb="rm"]');
        b?.classList.add('sure');
        if (b) b.textContent = 'Disconnect? Click again';
        // the list sits below the fold of Settings, and a button out of view is not measured
        b?.scrollIntoView({ block: 'center' });
      }),
    done: page =>
      page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('[data-vb="rm"]');
        b?.classList.remove('sure');
        if (b) b.textContent = 'Disconnect';
      }),
  },
];
