// What the tests of Edit and resend share: Stop's kit, the strip, the button under the last message and the box it is
// edited in as they show, and a check that starts from an empty chat.
import fs from 'node:fs';
import path from 'node:path';
import type { checks } from './checks.ts';
import type { Launched } from './launch.ts';
import { quiet } from './settled.ts';
import { stopKit } from './stopKit.ts';

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export async function editKit(l: Launched, c: ReturnType<typeof checks>) {
  const { page } = l;
  const k = await stopKit(l);
  const stored = (id: string) =>
    JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
  const held = () => page.evaluate(() => window.__fenmyr.sentHeld());
  const selected = () =>
    page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.card.sel')].map(e => e.dataset.id ?? '').sort());
  const select = (ids: string[]) =>
    page.evaluate(ids => {
      window.__fenmyr.selectOnly(ids);
      window.__fenmyr.applyToolbar();
    }, ids);
  const added = () => page.locator('#mcSees [data-chip="added"] .mcs-t').allTextContents();
  const chip = (kind: string) => page.locator(`#mcSees [data-chip="${kind}"]`);
  const isOut = async (kind: string) => !!(await chip(kind).getAttribute('class'))?.split(' ').includes('out');
  const button = page.locator('#mcList .mc-edit');
  const under = () => button.evaluateAll(els => els.map(e => e.previousElementSibling?.firstChild?.textContent));
  const box = page.locator('#mcList .mc-editing textarea');
  const send = page.locator('#mcList .mc-resend');
  const cancel = page.locator('#mcList .mc-editrow .mc-btn');
  // the box as it shows, with the message it stands in for, or nothing when no message is being edited
  const editing = () =>
    page.evaluate(() => {
      const box = document.querySelector('#mcList .mc-editing'),
        line = box?.previousElementSibling;
      if (!box) return null;
      return {
        of: line?.firstChild?.textContent,
        hidden: !line?.checkVisibility(),
        words: box.querySelector('textarea')?.value,
        send: box.querySelector('.mc-resend')?.textContent,
        note: box.querySelector('small')?.textContent,
      };
    });
  const go = async (id: string) => {
    await page.evaluate(id => window.__fenmyr.openBoard(id), id);
    await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
    await quiet(page, { motion: false });
  };
  async function pick(name: string, buffer: Buffer, mimeType: string) {
    await page.click('#mcSees .mcs-add');
    const chooser = page.waitForEvent('filechooser');
    await page.click('#rowMenu button:has-text("Picture or file…")');
    await (await chooser).setFiles([{ name, mimeType, buffer }]);
    await k.until(`${name} is added`, async () => (await added()).includes(name));
  }
  /** Asks `words`, which Claude Code then works on until it is stopped or `let()` go. */
  async function begin(words: string) {
    fs.writeFileSync(k.hold, '');
    await k.send(words);
    return k.running(words);
  }
  const letGo = () => fs.rmSync(k.hold, { force: true });
  async function stop(words: string, at = '.mc-send') {
    const pid = await begin(words);
    await k.asStop(at);
    await page.click(at);
    await k.gone(pid);
    await k.asSend(at);
    letGo();
  }
  /** Sends `words` and waits until she has answered. Her line can come as another goes, so counting lines won't do. */
  async function answered(words: string) {
    await k.send(words);
    const sent = await k.sentFor(words);
    await k.asSend();
    return sent;
  }
  async function fresh() {
    letGo();
    await k.asSend();
    if (await editing()) await cancel.click();
    await page.click('#mcNew');
    await page.fill('#mcInput', '');
    while ((await added()).length) await page.click('#mcSees [data-chip="added"] .mcs-x');
    await select([]);
    await quiet(page, { motion: false });
  }
  const check = (name: string, run: () => Promise<void>) =>
    c.check(name, async () => {
      await fresh();
      await run();
    });
  return {
    ...k,
    stored,
    held,
    selected,
    select,
    added,
    chip,
    isOut,
    edit: button,
    under,
    box,
    resend: send,
    cancel,
    editing,
    go,
    pick,
    begin,
    letGo,
    stop,
    answered,
    fresh,
    check,
  };
}
