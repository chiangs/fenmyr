import type { Scene } from './dark-scenes.ts';

export const CHAT_SCENES: Scene[] = [
  // a message she was stopped on, marked, with Edit and resend under it, and then being edited
  {
    name: 'chat stopped',
    run: async page => {
      await page.evaluate(() => {
        const { ask, askStop } = window.Fenmyr;
        let end = () => {};
        window.Fenmyr.ask = () => new Promise((_, no) => (end = () => no(new Error('stopped'))));
        window.Fenmyr.askStop = async () => {
          Object.assign(window.Fenmyr, { ask, askStop });
          // the next question waits until this one has ended
          end();
          return true;
        };
        void window.__fenmyr.ask('Group these by theme', false, undefined, true);
      });
      await page.focus('#mcInput');
      await page.keyboard.press('Control+.');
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
