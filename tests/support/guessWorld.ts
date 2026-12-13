import assert from 'node:assert';
import type { Card } from '../../src/shared/model.ts';
import { quiet } from './settled.ts';
import type { simWorld } from './simWorld.ts';

// What the test of Simulate's guesses reads off the page: the board as the page has it and the checklist of questions on it,
// Myra's chat, what the preview's frame says to Fenmyr, Ctrl+Z as the board hears it, the window's size, and a watch on how the
// page spends the time it takes to try the guesses.

// what the page keeps of the time the guesses are tried: how long, the longest it was held up, and that it was never at the
// same time as the result being worked out
export type Trying = { ms: number; gap: number; runs: number; overlap: number; mainMs: number };
declare global {
  interface Window {
    __guesses?: Trying;
  }
}

export const TITLE = 'Questions about the numbers';

export function guessWorld(w: Awaited<ReturnType<typeof simWorld>>) {
  const { page, frame, until } = w;

  // the board as the page has it
  type Made = { id: string; title: string; items: string[]; asks: boolean; x: number; y: number; w: number; h: number };
  const current = () =>
    page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      return {
        ids: b.cards.map(x => x.id),
        cards: b.cards,
        wires: b.wires,
        selected: window.__fenmyr.sel,
      };
    });
  const madeOf = (cards: readonly Card[]): Made[] =>
    cards.flatMap(x =>
      x.type === 'checklist' && x.title === TITLE
        ? [{ id: x.id, title: x.title, items: (x.items ?? []).map(i => i.t), asks: x.asks === true, ...box(x) }]
        : [],
    );
  const box = (x: Card) => ({ x: x.x, y: x.y, w: x.w, h: x.h });
  const made = async () => madeOf((await current()).cards);
  const chat = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#mcList .mc-msg')].map(m => ({
        who: [...m.classList].find(x => x === 'me' || x === 'myra') ?? '',
        text: m.firstChild?.textContent ?? '',
      })),
    );
  const logs = (words: string) =>
    until(async () => (await page.locator('.pv-log').innerText()).includes(words), `the log says ${words}`);
  // what the frame says is handled in the order it is said, so a line it logs after the guesses is proof it has dealt with them
  const frameSays = async (...messages: object[]) => {
    const handle = await page.locator('#pr-preview iframe').elementHandle();
    const f = await handle?.contentFrame();
    assert.ok(f, 'the preview has a frame');
    await f.evaluate(all => {
      for (const m of all) parent.postMessage({ fenmyrPreview: true, ...m }, '*');
    }, messages);
  };
  // the window at a size, tall enough that a screenshot has all of the preview, or wide enough to read the board beside it
  const setSize = async (width: number, height: number) => {
    await w.l.app.evaluate(
      ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height),
      {
        width,
        height,
      },
    );
    await quiet(page, { motion: false });
  };
  // Ctrl+Z as the board hears it: the preview's frame holds the focus after a press in it, so the key is sent to the page itself
  const undo = async () => {
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    );
    await quiet(page, { motion: false });
  };

  // the page's time guessing, from before the tab is opened: when each lot of runs is shown and when it is not
  const watchTrying = () =>
    frame.locator('body').evaluate(() => {
      const seen: Trying = { ms: 0, gap: 0, runs: 0, overlap: 0, mainMs: 0 };
      window.__guesses = seen;
      let tryingSince: number | undefined;
      let mainSince: number | undefined;
      let last = performance.now();
      const tick = () => {
        const now = performance.now();
        if (tryingSince !== undefined) seen.gap = Math.max(seen.gap, now - last);
        last = now;
        setTimeout(tick, 0);
      };
      tick();
      new MutationObserver(() => {
        // not the whole body, whose script holds these words too
        const aside = document.querySelector('aside[aria-label="What this assumes"]')?.textContent ?? '';
        const panel = document.querySelector('[role="tabpanel"]')?.textContent ?? '';
        const now = performance.now();
        const trying = aside.includes('Trying each guess lower and higher…');
        const main = panel.includes('Working it out again…') || panel.includes('Working out the runs…');
        if (trying && main) seen.overlap++;
        if (trying && tryingSince === undefined) [tryingSince, last] = [now, now];
        if (!trying && tryingSince !== undefined) {
          seen.ms += now - tryingSince;
          seen.runs++;
          tryingSince = undefined;
        }
        if (main && mainSince === undefined) mainSince = now;
        if (!main && mainSince !== undefined) {
          seen.mainMs += now - mainSince;
          mainSince = undefined;
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  const seenTrying = async (): Promise<Trying> => {
    const got = await frame.locator('body').evaluate(() => window.__guesses);
    assert.ok(got, 'the page is being watched');
    return got;
  };

  return { current, made, chat, logs, frameSays, setSize, undo, watchTrying, seenTrying };
}
