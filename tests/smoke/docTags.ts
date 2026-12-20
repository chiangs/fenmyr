import { chatOpen, type Smoke, until } from './kit.ts';

// A Doc takes tags as a note does, though it is a pill with no room inside for them: "+ tag" on its bottom edge adds one,
// the chip hangs from that edge below its title and without growing the card, the × removes it, undo brings it back, and
// neither button shows once the Doc is let go of, though the chip stays. The tag joins the board's list, and the bar's
// tag count follows, and /tag finds the Doc.
export async function docTags(t: Smoke) {
  const { page } = t;
  const id = await page.evaluate(() => {
    const M = window.__fenmyr,
      v = M.view,
      c = {
        id: 'doc-tags',
        type: 'doc' as const,
        x: Math.round((innerWidth / 2 - v.x) / v.z) - 120,
        y: Math.round((innerHeight / 2 - v.y) / v.z) - 26,
        w: 240,
        h: 52,
        r: 0,
        title: 'Background reading',
      };
    M.board.cards.push(c);
    M.renderCard(c);
    M.selectOnly([c.id]);
    return c.id;
  });
  const sel = `[data-id="${id}"]`,
    state = () =>
      page.evaluate(i => {
        const b = window.__fenmyr.board,
          c = b.cards.find(k => k.id === i);
        return { tags: c?.tags ?? [], board: b.tags ?? [], h: c?.h };
      }, id);
  await until(t, i => document.querySelector(`[data-id="${i}"] .nt-add`)?.getBoundingClientRect().width, id);
  const soloShown = await page.locator(`${sel} .nt-add`).first().isVisible();
  await page.locator(`${sel} .nt-add`).click();
  await page.waitForFunction(() => document.activeElement?.matches('#tagAdd input'), null, { timeout: 8000 });
  await page.keyboard.type('ignore');
  await page.keyboard.press('Enter');
  await until(t, i => window.__fenmyr.board.cards.find(k => k.id === i)?.tags?.join() === 'ignore', id);
  await until(t, i => document.querySelectorAll(`[data-id="${i}"] > .ntags i`).length === 1, id);
  await until(t, () => document.querySelector('#selbar [data-pop="tags"] b')?.textContent === '1');
  const added = await state(),
    barCount = await page.evaluate(() => document.querySelector('#selbar [data-pop="tags"] b')?.textContent),
    seen = await page.evaluate(i => {
      const el = document.querySelector(`[data-id="${i}"]`),
        title = el?.querySelector('.text')?.getBoundingClientRect(),
        chip = el?.querySelector(':scope > .ntags i')?.getBoundingClientRect(),
        card = el?.getBoundingClientRect();
      return {
        words: el?.querySelector(':scope > .ntags i')?.textContent,
        belowTitle: !!title && !!chip && chip.top >= title.bottom,
        hangs: !!chip && !!card && chip.bottom > card.bottom && chip.top < card.bottom,
        height: el instanceof HTMLElement ? el.offsetHeight : 0,
      };
    }, id),
    xShown = await page.locator(`${sel} .nt-x`).first().isVisible();
  await page.locator(`${sel} .nt-x`).click();
  await until(t, i => !window.__fenmyr.board.cards.find(k => k.id === i)?.tags?.length, id);
  await until(t, i => !document.querySelector(`[data-id="${i}"] > .ntags`), id);
  const removed = await state(),
    soloBack = await page.evaluate(i => !!document.querySelector(`[data-id="${i}"] > .nt-add.solo`), id);
  await page.keyboard.press('Control+z');
  await until(t, i => window.__fenmyr.board.cards.find(k => k.id === i)?.tags?.join() === 'ignore', id);
  await until(t, i => document.querySelectorAll(`[data-id="${i}"] > .ntags i`).length === 1, id);
  const undone = await state();
  await page.mouse.click(700, 120);
  await until(t, i => !document.querySelector(`[data-id="${i}"] .nt-add`)?.getBoundingClientRect().width, id);
  const buttonsHidden = !(await page.locator(`${sel} .nt-x`).first().isVisible()),
    chipStays = await page.locator(`${sel} > .ntags i`).first().isVisible();
  await page.keyboard.press('Control+f');
  await until(t, () => window.__t.el('#mChat').checkVisibility({ visibilityProperty: true }));
  await page.fill('#mcInput', '/tag ignore');
  await page.press('#mcInput', 'Enter');
  await until(t, () => !window.__t.el('#findBar').hidden && window.__t.text('#fbCount') === '1 of 1');
  const found = await page.evaluate(() => ({
    count: window.__t.text('#fbCount'),
    hit: window.__t.all('.card.find-cur').map(c => c.dataset.id),
  }));
  await page.keyboard.press('Escape');
  await until(t, () => window.__t.el('#findBar').hidden);
  await chatOpen(t, false);
  t.checkAll('docTags', {
    soloShown,
    adds: added.tags.join() === 'ignore' && added.board.includes('ignore'),
    barCount: barCount === '1',
    chipWords: seen.words === '#ignore×',
    belowTitle: seen.belowTitle,
    hangs: seen.hangs,
    sameSize: added.h === 52 && seen.height === 52,
    xShown,
    removes: removed.tags.length === 0 && !removed.board.includes('ignore'),
    soloBack,
    undo: undone.tags.join() === 'ignore' && undone.board.includes('ignore'),
    quietWhenUnselected: buttonsHidden,
    chipStays,
    slashTag: found.count === '1 of 1' && found.hit.join() === id,
  });
}
