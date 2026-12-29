import fs from 'node:fs';
import path from 'node:path';
import { still } from '../support/settled.ts';
import { type Smoke, until } from './kit.ts';

// every icon the code asks for by name, wherever it is on screen: Icon('name') anywhere in the renderer
function namedIcons() {
  const root = path.join(import.meta.dirname, '../../src/web'),
    names = new Set<string>(),
    walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts'))
          for (const m of fs.readFileSync(p, 'utf8').matchAll(/\bIcon\('([a-z0-9-]+)'/g)) names.add(m[1] ?? '');
      }
    };
  walk(root);
  return [...names];
}

// Icons, the default board font, the starter boards and the Kanban template.
export async function look(t: Smoke) {
  const { page } = t;
  // icons: everything the page draws is in the icon set, the Icon style setting switches the weight, and a name nobody drew shows a placeholder
  const ico = await page.evaluate(async () => {
    const T = window.__t,
      shown = (sel: string) => [...document.querySelectorAll(sel)].some(g => getComputedStyle(g).display !== 'none'), // SVG groups, so not T.all
      drawn = [...document.querySelectorAll('svg[data-ico]')].flatMap(s =>
        s instanceof SVGElement && s.dataset.ico ? [s.dataset.ico] : [],
      ),
      res = {
        gridShapes: T.all('#gridShapes button')
          .map(b => b.dataset.gshape)
          .join(),
        missing: [...new Set(drawn.filter(n => !window.iconKnown(n) || n === 'missing'))],
        count: document.querySelectorAll('#tools svg.ico').length,
        pick: window.iconList().length,
        placeholder: /data-ico="move_horiz"[^>]*data-tip="move_horiz"/.test(window.Icon('move_horiz')),
        regular: shown('#tools .ico-r') && !shown('#tools .ico-d'),
        duo: false,
      };
    T.click('[data-seg="iconStyle"] [data-v="duotone"]');
    await T.until(() => document.body.classList.contains('icons-duo'));
    res.duo =
      document.body.classList.contains('icons-duo') &&
      shown('#tools .ico-d') &&
      !shown('#tools .ico-r') &&
      document.querySelectorAll('#tools svg.ico .ico-d .t').length > 10;
    T.click('[data-seg="iconStyle"] [data-v="regular"]');
    return res;
  });
  t.check('gridShapes', ico.gridShapes === 'none,dot,cross,square,cloudberry,berry,leaf', ico.gridShapes);
  const unknown = await page.evaluate(names => names.filter(n => !window.iconKnown(n)), namedIcons());
  t.checkAll('icons', {
    noneMissing: !ico.missing.length,
    namesKnown: !unknown.length,
    count: ico.count >= 19,
    pick: ico.pick > 150,
    placeholder: ico.placeholder,
    regular: ico.regular,
    duo: ico.duo,
  });
  // Settings → Appearance → Default font: board text and docs change, the app's own panels don't, and choosing Myra's own puts it back
  const font = await page.evaluate(async () => {
    const T = window.__t,
      fam = (sel: string) => getComputedStyle(T.el(sel)).fontFamily;
    T.click('#gearBtn');
    await T.until(() => T.el('#settings').classList.contains('on'));
    T.click('#setTabs [data-tab="appearance"]');
    await T.until(() => T.el('#setTabs [data-tab="appearance"]').getAttribute('aria-selected') === 'true');
    const before = fam('.card.bigTitle .text');
    T.click('#defaultFontBtn');
    await T.until(() => document.querySelector('#fontPop .dp-font'));
    const pick = T.all('#fontPop .dp-font').find(
      b => b.dataset.bfont && b.dataset.bfont !== 'Figtree' && !b.querySelector('small'),
    ); // a font installed here (no network in the test)
    const name = pick?.dataset.bfont ?? '';
    pick?.click();
    await T.until(() => !name || fam('.card.bigTitle .text').includes(name));
    const chosen =
      !!name &&
      fam('.card.bigTitle .text').includes(name) &&
      fam('.box').includes('Figtree') &&
      !fam('.box').includes(name) &&
      T.text('#defaultFontBtn') === name;
    T.click('#defaultFontBtn');
    await T.until(() => document.querySelector('#fontPop [data-bfont=""]'));
    T.click('#fontPop [data-bfont=""]');
    await T.until(() => fam('.card.bigTitle .text') === before);
    const back = fam('.card.bigTitle .text') === before;
    T.click('#setClose');
    await T.until(() => !T.el('#settings').classList.contains('on'));
    return { chosen, back };
  });
  t.checkAll('defaultFont', font);
  // the new starter boards open as their own boards, with their cards (and, for the tree, its lines)
  const starters = await page.evaluate(async () => {
    const T = window.__t,
      res: Record<string, { name: boolean; cards: number }> = {};
    for (const [name, key, least] of [
      ['OKRs and opportunities', 'tree', 12],
      ['Product kickoff', 'kickoff', 18],
      ['Org chart', 'org', 11],
      ['Flow chart', 'flow', 9],
      ['Swim lanes', 'lanes', 16],
    ] as const) {
      T.click('#tools [data-add="tpl"]');
      await T.until(() => T.el('#tplPick').classList.contains('on'));
      T.click(`[data-starter="${name}"]`);
      await T.until(() => window.__fenmyr.board.name === name && document.querySelectorAll('.card').length >= least);
      res[key ?? ''] = { name: T.input('#boardName').value === name, cards: document.querySelectorAll('.card').length };
    }
    return res;
  });
  t.checkAll('starters', {
    tree: starters.tree?.name && (starters.tree.cards ?? 0) >= 12,
    kickoff: starters.kickoff?.name && (starters.kickoff.cards ?? 0) >= 18,
    org: starters.org?.name && (starters.org.cards ?? 0) >= 11,
    flow: starters.flow?.name && (starters.flow.cards ?? 0) >= 9,
    lanes: starters.lanes?.name && (starters.lanes.cards ?? 0) >= 16,
  });
  // Kanban adds columns with names and counts to the board; right-clicking a name offers the column menu
  const kanban = await page.evaluate(async () => {
    const T = window.__t;
    T.click('#tools [data-add="tpl"]');
    await T.until(() => T.el('#tplPick').classList.contains('on'));
    T.click('[data-tpl="kanban"]');
    await T.until(() => T.all('.kb-h').length >= 3);
    const hs = T.all('.kb-h');
    return {
      cols: hs.map(h => h.querySelector('.text')?.textContent).join(),
      counts: hs.map(h => h.querySelector('.kb-n')?.textContent).join(),
    };
  });
  await still(page);
  const at = await page.evaluate(() => {
    const q = window.__t.all('.kb-h')[1]?.getBoundingClientRect();
    return q ? [q.x + 20, q.y + 12] : [0, 0];
  });
  await page.mouse.click(at[0] ?? 0, at[1] ?? 0, { button: 'right' });
  await until(t, () => document.querySelector('#rowMenu button'));
  const menu = await page.evaluate(() => window.__t.all('#rowMenu button').map(b => b.textContent ?? ''));
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
  t.checkAll('kanban', {
    cols: kanban.cols === 'To do,Doing,Done',
    counts: kanban.counts === '2,1 / 3,1',
    menu: menu.includes('Rename column') && menu.includes('Delete column') && menu.includes('Limit 5'),
  });
  // the Workshop planning board: nine sections (phases, risks, modules, lessons), the four kanbans, a checklist for every list of checks, risks as a kanban, and nothing drawn on top of anything else
  const before = await page.evaluate(() => window.__fenmyr.board.id);
  const opened = await page.evaluate(async () => {
    const T = window.__t;
    T.click('#tools [data-add="tpl"]');
    await T.until(() => T.el('#tplPick').classList.contains('on'));
    T.click('[data-starter="Workshop planning"]');
    await T.until(
      () => window.__fenmyr.board.name === 'Workshop planning' && document.querySelectorAll('.card').length >= 110,
    );
    return {
      name: T.input('#boardName').value === 'Workshop planning',
      cards: document.querySelectorAll('.card').length,
    };
  });
  const workshop = await page.evaluate(() => {
    const cards = window.__fenmyr.board.cards,
      inCollection = new Set(cards.flatMap(c => (c.type === 'collection' ? c.kids : []))),
      top = cards.filter(c => c.type !== 'section' && c.type !== 'bigTitle' && !inCollection.has(c.id)),
      kanbans = cards.flatMap(c => (c.type === 'collection' && c.kanban ? [c] : []));
    const overlaps = top.filter((a, i) =>
      top.slice(i + 1).some(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h),
    ).length;
    const risks = kanbans.find(k => k.name?.startsWith('9 ·'));
    return {
      sections: cards.filter(c => c.type === 'section').length,
      kanbans: kanbans.length,
      checklists: cards.filter(c => c.type === 'checklist').length,
      overlaps,
      risks: risks?.kids.length === 6 && risks.colNames?.join() === 'To assess,High impact,Medium impact,Low impact',
      due: !!cards.find(c => c.type === 'note' && c.title === 'T-0'),
      // frosted sections sit behind the collections they hold (in front, they would blur the collection headers)
      behind: (() => {
        const z = (cls: string) =>
          Number(getComputedStyle(document.querySelector(`#cards > .card.${cls}`) ?? document.body).zIndex);
        return z('section') < z('collection');
      })(),
    };
  });
  // the header of a collection and of a kanban column is what you click, not the frosted section behind it
  const collectionId = await page.evaluate(() => {
    const M = window.__fenmyr,
      collection = M.board.cards.find(c => c.type === 'collection' && c.kanban);
    if (!collection) return '';
    M.view.z = 1;
    M.view.x = innerWidth / 2 - (collection.x + collection.w / 2);
    M.view.y = innerHeight / 2 - (collection.y + 60);
    M.applyView();
    return collection.id;
  });
  await still(page);
  const headHit = await page.evaluate(id => {
    const head = document.querySelector(`[data-id="${id}"] .collection-header`)?.getBoundingClientRect(),
      hit = head && document.elementFromPoint(head.x + head.width / 2, head.y + head.height / 2);
    return !!id && hit?.closest('.card')?.getAttribute('data-id') === id;
  }, collectionId);
  t.checkAll('workshop', {
    headerClickable: headHit,
    opens: opened.name && opened.cards >= 110,
    sections: workshop.sections === 9,
    kanbans: workshop.kanbans === 4,
    checklists: workshop.checklists === 16,
    noOverlap: workshop.overlaps === 0,
    risks: workshop.risks,
    timeline: workshop.due,
    sectionsBehind: workshop.behind,
  });
  await page.evaluate(id => window.__fenmyr.openBoard(id), before);
  await until(t, id => window.__fenmyr.board.id === id && document.querySelector('#cards .card'), before);
}

// the count as the stored board has it, and as the header shows it after another board was opened and this one again
async function countAfterSwitch(t: Smoke, id: string) {
  const { page } = t;
  return page.evaluate(async id => {
    const M = window.__fenmyr,
      F = window.Fenmyr,
      here = M.board.id;
    if (!F) throw new Error('no bridge');
    const other = (await F.list()).find(b => b.id !== here);
    if (!other) throw new Error('no other board');
    await M.openBoard(other.id);
    const stored = (await F.load(here))?.cards?.find(c => c.id === id);
    await M.openBoard(here);
    const badge = document.querySelector(`[data-id="${id}"] .collection-header .kb-n`);
    return { stored: stored?.type === 'collection' && stored.count === true, shown: badge?.textContent ?? null };
  }, id);
}

// a collection's header can show how many cards are inside: from the selection bar or the right-click menu, following the
// cards as they come and go, and not available while the header is hidden
export async function collectionCount(t: Smoke) {
  const { page } = t;
  const state = () =>
    page.evaluate(() => {
      const M = window.__fenmyr,
        c = M.board.cards.find(x => x.type === 'collection' && x.name === 'Count me'),
        badge = document.querySelector(`[data-id="${c?.id}"] .collection-header .kb-n`),
        btn = document.querySelector('#selbar [data-sb="count"]');
      return {
        id: c?.id ?? '',
        saved: c?.type === 'collection' ? !!c.count : null,
        shown: badge?.textContent ?? null,
        tip: badge?.getAttribute('data-tip') ?? null,
        btn: btn instanceof HTMLButtonElement ? { on: btn.classList.contains('on'), disabled: btn.disabled } : null,
      };
    });
  const select = () =>
    page.evaluate(() => {
      const M = window.__fenmyr,
        c = M.board.cards.find(x => x.type === 'collection' && x.name === 'Count me');
      if (c) {
        M.selectOnly([c.id]);
        M.fit([c]);
      }
      document.getElementById('selbar')?.removeAttribute('data-key');
      M.placeSelbar();
    });
  // the count the collection's header shows, or none (-1)
  const shows = (n: number) =>
    until(
      t,
      n => {
        const c = window.__fenmyr.board.cards.find(x => x.type === 'collection' && x.name === 'Count me'),
          badge = document.querySelector(`[data-id="${c?.id}"] .collection-header .kb-n`);
        return n === -1 ? !badge : badge?.textContent === String(n);
      },
      n,
    );
  // the selection bar has its count button, and it is off (1) or on (0) as the header lets it be
  const barButton = (disabled: boolean) =>
    until(
      t,
      off => {
        const btn = document.querySelector('#selbar [data-sb="count"]');
        return btn instanceof HTMLButtonElement && btn.disabled === !!off;
      },
      disabled ? 1 : 0,
    );
  const menu = async () => {
    const box = await page.locator('.card.collection:has-text("Count me")').boundingBox();
    if (!box) throw new Error('no collection');
    await page.mouse.click(box.x + 20, box.y + 20, { button: 'right' }); // the header, or the frame when the header is hidden
    await until(t, () => document.querySelector('#rowMenu button'));
    const items = await page.evaluate(() =>
      window.__t.all('#rowMenu button').map(b => ({ text: b.textContent ?? '', disabled: b.hasAttribute('disabled') })),
    );
    return items;
  };
  await page.evaluate(async () => {
    await window.__fenmyr.applyMyra({
      say: 'ok',
      collections: [{ name: 'Count me', x: 0, y: 1500 }],
      add: [
        { type: 'note', body: 'one', in: 'Count me' },
        { type: 'note', body: 'two', in: 'Count me' },
      ],
    });
  });
  await until(t, () => {
    const c = window.__fenmyr.board.cards.find(x => x.type === 'collection' && x.name === 'Count me');
    return c?.type === 'collection' && c.kids.length === 2 && !!document.querySelector(`[data-id="${c.id}"]`);
  });
  await select();
  await barButton(false);
  const before = await state();
  await page.click('#selbar [data-sb="count"]');
  await shows(2);
  // the bar draws its button again apart from the header, so it can be a step behind the count
  await until(t, () => document.querySelector('#selbar [data-sb="count"]')?.classList.contains('on'));
  const on = await state();
  await page.keyboard.press('Control+z');
  await shows(-1);
  const undone = await state();
  await select();
  await page.click('#selbar [data-sb="count"]');
  await shows(2);
  await page.evaluate(async () => {
    await window.__fenmyr.applyMyra({ say: 'ok', add: [{ type: 'note', body: 'three', in: 'Count me' }] });
  });
  await shows(3);
  const three = await state();
  // right-click: Hide count turns it off, then Show count turns it back on
  const countItem = async (label: string, then: number) => {
    const items = await menu(),
      item = items.find(i => i.text === label);
    if (item && !item.disabled) {
      await page.locator('#rowMenu button', { hasText: label }).click();
      await shows(then);
    } else await page.keyboard.press('Escape');
    return item;
  };
  const hideItem = await countItem('Hide count', -1),
    viaMenuOff = await state(),
    showItem = await countItem('Show count', 3),
    viaMenuOn = await state();
  await page.mouse.click(5, 300);
  await select();
  await page.click('#selbar [data-sb="head"]');
  await shows(-1);
  await barButton(true);
  const noHeader = await state();
  const itemsOff = await menu(),
    showOff = itemsOff.find(i => i.text.endsWith('count'));
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
  await select();
  await page.click('#selbar [data-sb="head"]'); // header back: the count is still on
  await shows(3);
  await barButton(false);
  const headBack = await state();
  const kept = await countAfterSwitch(t, headBack.id);
  t.checkAll('collectionCount', {
    storedOnDisk: kept.stored,
    backAfterSwitch: kept.shown === '3',
    offByDefault: before.shown === null && before.saved === false,
    buttonReady: before.btn?.disabled === false && before.btn.on === false,
    barShows: on.shown === '2' && on.tip === '2 cards' && on.saved === true && on.btn?.on === true,
    undo: undone.shown === null && undone.saved === false,
    followsCards: three.shown === '3',
    menuHides: !!hideItem && !hideItem.disabled && viaMenuOff.shown === null && viaMenuOff.saved === false,
    menuShows: !!showItem && !showItem.disabled && viaMenuOn.shown === '3' && viaMenuOn.saved === true,
    headerOffDisablesBar: noHeader.shown === null && noHeader.btn?.disabled === true,
    headerOffDisablesMenu: !!showOff && showOff.disabled,
    headerBackKeepsCount: headBack.shown === '3' && headBack.btn?.disabled === false,
  });
}
