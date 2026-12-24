import { rect, still } from '../support/settled.ts';
import { type Smoke, until } from './kit.ts';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

// Pictures never live inside a note: pasted into a note they become a connected picture card (or replace an empty
// note); a linked pair sent to Unsorted comes back together.
export async function pictures(t: Smoke) {
  const { page } = t;
  const putImg = () =>
    page.evaluate(async u => {
      const b = await (await fetch(u)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
    }, PNG);
  // pasted, and the picture is on the board (or in the note's place) beside it
  const paste = async () => {
    const had = await page.evaluate(() => window.__fenmyr.board.cards.filter(c => c.type === 'image').length);
    await putImg();
    await page.keyboard.press('Control+v');
    await until(t, had => window.__fenmyr.board.cards.filter(c => c.type === 'image').length > Number(had), had);
  };
  const clear = () =>
    page.evaluate(() => {
      const M = window.__fenmyr;
      M.board.cards.length = 0;
      M.board.wires.length = 0;
      M.board.tray.length = 0;
      delete M.board.trayWires;
      M.renderAll();
      M.renderTray();
    });
  const snap = () =>
    page.evaluate(() => {
      const M = window.__fenmyr;
      return {
        types: M.board.cards.map(c => c.type).join(),
        text: M.board.cards.find(c => c.type === 'note')?.body,
        wires: M.board.wires.length,
        w: M.board.wires[0]?.w,
        tray: M.board.tray.map(c => c.type + (c.tie ? '*' : '')).join(),
        trayWires: (M.board.trayWires || []).length,
        inline: document.querySelectorAll('.card .note-body img').length,
      };
    });
  const newNote = async (words?: string) => {
    const id = await page.evaluate(() => window.__fenmyr.newNote());
    await until(t, id => window.__fenmyr.editing === id, id);
    if (words) await page.keyboard.type(words);
  };
  // where the first card sits on screen, to press on it, low on the card: the selection bar of a card near the top of the
  // board may stand over its top
  const firstCard = () =>
    page.evaluate(() => {
      const M = window.__fenmyr,
        z = M.view.z,
        rr = window.__t.el('#stage').getBoundingClientRect(),
        c = M.board.cards[0];
      return c
        ? { x: c.x * z + M.view.x + rr.left + 40, y: c.y * z + M.view.y + rr.top + Math.max(30, c.h * z - 20) }
        : { x: 0, y: 0 };
    });
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };
  const toTray = async () => {
    // the press is aimed at where the view will be after a fit, which glides for half a second; the cards and the tray
    // are read once it has settled
    await still(page);
    const tr = await rect(page, '#tray');
    await drag(await firstCard(), { x: tr.x + 60, y: tr.y + 60 });
    const sent = () => window.__fenmyr.board.cards.length === 0 && window.__fenmyr.board.tray.length > 0;
    await until(t, sent);
    // a wait that ran out is left to the check that reads the state, but here the next step would only wait 30 s for an
    // item that is not coming, and say nothing of why
    if (!(await page.evaluate(sent)))
      throw new Error(
        `dropping on Unsorted left ${await page.evaluate(() => {
          const M = window.__fenmyr;
          return JSON.stringify({
            cards: M.board.cards.map(c => c.id),
            tray: M.board.tray.map(c => c.id),
            sel: [...M.sel],
          });
        })}`,
      );
  };
  // the tied group in Unsorted comes out whole: `count` cards on the board, none left in the tray
  const pull = async (count: number) => {
    const it = page.locator('#trayList .tray-item').first();
    await it.scrollIntoViewIfNeeded();
    const b = await it.boundingBox();
    if (!b) throw new Error('nothing in Unsorted');
    await drag({ x: b.x + 20, y: b.y + 10 }, { x: 500, y: 400 });
    await until(t, n => window.__fenmyr.board.cards.length === n && !window.__fenmyr.board.tray.length, count);
    await still(page);
  };
  const selectAll = () =>
    page.evaluate(() => {
      const M = window.__fenmyr;
      M.selectOnly(M.board.cards.map(c => c.id));
      M.fit(M.board.cards);
    });

  await clear();
  await newNote('hello');
  await paste();
  const a = await snap();
  await clear();
  await newNote();
  await paste();
  const d = await snap();
  await clear();
  await newNote('pair');
  await paste();
  await page.evaluate(() => {
    const l = window.__fenmyr.board.wires[0];
    if (l) l.w = 6;
  });
  await selectAll();
  await still(page);
  await toTray();
  const away = await snap();
  await pull(2);
  const back = await snap();
  await clear();
  await page.evaluate(src => {
    const M = window.__fenmyr;
    for (let i = 0; i < 3; i++)
      M.board.cards.push({ id: `cp${i}`, type: 'image', x: i * 300, y: 0, w: 260, h: 180, src, r: 0 });
    M.renderAll();
    M.fit(M.board.cards);
  }, PNG);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await newNote('hello');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const M = window.__fenmyr,
      n = M.board.cards.find(c => c.type === 'note');
    if (n) M.selectOnly([n.id]);
  });
  await paste();
  await still(page);
  const images = await page.evaluate(() => window.__fenmyr.board.cards.filter(c => c.type === 'image').length); // the 3 copied ones plus the one pasted, and no re-pasted copies
  // a note inside a group: its picture joins the group; and undo after pulling a tied group out of Unsorted keeps their connectors
  await clear();
  await page.evaluate(src => {
    const M = window.__fenmyr;
    M.board.cards.push(
      { id: 'g1', type: 'note', x: 0, y: 0, w: 220, h: 140, color: 'white', body: 'one', r: 0, group: 'G' },
      { id: 'g2', type: 'image', x: 400, y: 0, w: 220, h: 140, src, r: 0, group: 'G' },
    );
    M.board.wires.push({ id: 'gl', a: 'g1', b: 'g2' });
    M.renderAll();
    M.fit(M.board.cards);
    M.selectOnly(['g1']);
  }, PNG);
  await paste();
  const grouped = await page.evaluate(() => window.__fenmyr.board.cards.filter(c => c.group === 'G').length);
  await selectAll();
  await toTray();
  // sleeps on purpose: an edit becomes an undo step 350 ms after it (history.ts), so pulling the group out sooner leaves no step back to Unsorted
  await page.waitForTimeout(400);
  await pull(3);
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await page.keyboard.press('Control+z');
  await until(t, () => window.__fenmyr.board.tray.length === 3);
  const undone = await snap();
  await pull(3);
  const afterUndo = await snap();
  t.checkAll('notePics', {
    beside: a.types === 'note,image' && a.text === 'hello' && a.wires === 1 && !a.inline,
    replaced: d.types === 'image' && d.wires === 0,
    tied:
      away.types === '' && away.tray.split(',').every(x => x.endsWith('*')) && away.trayWires === 1 && away.wires === 0,
    noDup: images === 4,
    joinsGroup: grouped === 3,
    undoKeepsWires:
      undone.tray.split(',').length === 3 && afterUndo.wires === 2 && afterUndo.types.split(',').length === 3,
    together:
      back.types.split(',').sort().join() === 'image,note' &&
      back.wires === 1 &&
      back.w === 6 &&
      back.tray === '' &&
      back.trayWires === 0,
  });
  await clear();
}
