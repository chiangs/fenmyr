import type { Scene } from './dark-scenes.ts';

export const CHAT_SCENES: Scene[] = [
  // a message she was stopped on, marked, with Edit and resend under it, and then being edited
  {
    name: 'chat stopped',
    run: async page => {
      // asked and stopped in one go: where there is no Claude Code, as on CI, a question left to itself fails first and
      // takes the button with it
      await page.evaluate(() => {
        void window.__fenmyr.ask('Group these by theme', false, undefined, true);
        const box = document.getElementById('mcInput');
        box?.focus();
        box?.dispatchEvent(new KeyboardEvent('keydown', { key: '.', ctrlKey: true, bubbles: true, cancelable: true }));
      });
      await page.waitForSelector('#mcList .mc-edit', { timeout: 8000 });
    },
  },
  // by an event and not the mouse, which would lie over the menu the next scene opens
  {
    name: 'chat editing',
    run: page => page.locator('#mcList .mc-edit').dispatchEvent('click'),
    done: page => page.locator('#mcList .mc-editrow .mc-btn').dispatchEvent('click'),
  },
];
