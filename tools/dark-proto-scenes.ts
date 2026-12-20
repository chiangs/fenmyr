// The scenes of tools/dark-scenes.ts on a prototype board: a screens prototype, then a process one, whose preview has buttons of
// its own, Put spec on board and the Compare with menu. The screens one comes back after it, so the scenes after see the board
// they always have. The Escape the scenes press is here too.
import type { Page } from 'playwright';
import { freshRepo, openPrototype } from '../tests/support/prototype.ts';
import type { Scene } from './dark-scenes.ts';

// Escape, then a pause: while the chat is open its strip redraws on a key's release, one timer later, with whatever is
// selected then, so a selection made straight after Escape would be in the strip in one run and not in the next
export const pressEscape = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
};

export const PROTO_SCENES: Scene[] = [
  {
    name: 'prototype',
    run: async page => {
      await pressEscape(page);
      await openPrototype(page, freshRepo('fenmyr-sweep-').repo);
      await page.waitForSelector('#prGit', { timeout: 8000 });
    },
  },
  {
    name: 'process prototype',
    run: async page => {
      await openPrototype(page, freshRepo('fenmyr-sweep-').repo, { kind: 'process' });
      await page.waitForSelector('#pr-preview [data-pv="spec"]', { timeout: 8000 });
    },
    done: async page => {
      await openPrototype(page, freshRepo('fenmyr-sweep-').repo);
      await page.waitForSelector('#prGit', { timeout: 8000 });
    },
  },
];
