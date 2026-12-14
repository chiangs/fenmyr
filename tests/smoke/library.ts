import fs from 'node:fs';
import path from 'node:path';
import { type Smoke, until } from './kit.ts';
import { vaultOps } from './vaultOps.ts';

// Your own templates, and Obsidian vaults: connecting one, notes on the board, and Myra reading them.
export async function library(t: Smoke) {
  await templates(t);
  await vaults(t);
  await vaultAI(t);
  await vaultTasks(t);
  await vaultOps(t);
}

// save the board as a template, see it under Yours, add it to a board (twice: new ids each time) and open it as a new board
async function templates(t: Smoke) {
  const res = await t.page.evaluate(async () => {
    const T = window.__t,
      M = window.__fenmyr;
    const tpl = await M.saveAsTemplate('Smoke template', null, { desc: 'For testing', mode: 'add' });
    const saved = !!tpl && tpl.name === 'Smoke template' && tpl.cards.length > 3;
    T.click('#tools [data-add="tpl"]');
    await T.until(() => T.el('#tplPick').classList.contains('on'));
    const row = T.el('[data-mine]'),
      words = row.textContent ?? '',
      listed =
        words.includes('Smoke template') && words.includes('For testing') && words.includes('Adds to this board');
    const before = M.board.cards.length;
    row.click();
    await T.until(() => M.board.cards.length > before);
    const mid = M.board.cards.length;
    T.click('#tools [data-add="tpl"]');
    await T.until(() => T.el('#tplPick').classList.contains('on'));
    T.click('[data-mine]');
    await T.until(() => M.board.cards.length > mid);
    const adds =
      mid > before &&
      M.board.cards.length === mid + (mid - before) &&
      new Set(M.board.cards.map(c => c.id)).size === M.board.cards.length;
    const id = M.board.id;
    if (tpl) await M.useTemplate(tpl, 'new');
    await T.until(() => M.board.id !== id && M.board.name === 'Smoke template');
    const asNew =
      !!tpl && M.board.id !== id && M.board.name === 'Smoke template' && M.board.cards.length === tpl.cards.length;
    return { saved, listed, adds, asNew };
  });
  t.checkAll('templates', res);
}

// connect a vault, give this board access, add a note (private ones stay out), flip it, load its full text (never saved), then take access away
async function vaults(t: Smoke) {
  const { page, data } = t,
    vp = path.join(data, 'vault');
  fs.cpSync(path.join(import.meta.dirname, '..', 'sample-vault'), vp, { recursive: true });
  fs.writeFileSync(
    path.join(vp, 'Reading', 'Long.md'),
    '# Long\n\n' +
      Array.from(
        { length: 40 },
        (_, i) => `Paragraph ${i + 1} of a long note, long enough to push the end well past the preview.`,
      ).join('\n\n') +
      '\n\nZZ-END\n',
  );
  const res = await page.evaluate(async vp => {
    const T = window.__t,
      M = window.__fenmyr;
    const v = await Fenmyr.vaultAdd(vp);
    await Fenmyr.vaultUpdate(v.id, { off: ['Private'] });
    M.board.vaultAccess = [{ vault: v.id, folders: [''], ai: false, write: false, writeTo: 'Myra' }];
    M.openVaultPicker();
    await T.waitFor('#vaultPick .vp-row');
    const names = T.all('#vaultPick .vp-row b')
      .map(b => b.textContent)
      .sort();
    // the search narrows the list to the one note, which is added and drawn
    const add = async (q: string, title: string) => {
      const box = T.input('#vpQ');
      box.value = q;
      box.dispatchEvent(new Event('input'));
      await T.until(() => T.all('#vaultPick .vp-row b').length === 1 && T.text('#vaultPick .vp-row b') === title);
      T.click('#vaultPick .vp-row');
      await T.until(() => M.board.cards.some(x => x.type === 'vaultNote' && x.title === title));
      await T.until(() => document.querySelector(`.card.vaultNote .vn-title`)?.textContent);
    };
    await add('trip', 'Trip plan');
    const c = M.board.cards.find(x => x.type === 'vaultNote'),
      first = {
        names: names.join(),
        title: c?.title,
        tags: c?.tags?.join(),
        shown: !!document.querySelector('.card.vaultNote .vn-title')?.textContent,
        // the tool is always in the panel; with access to a vault it is no longer inactive
        tool: T.el('[data-add="vnote"]').getAttribute('aria-disabled') !== 'true',
      };
    // flip to the back, ask for the full text: shown, but never stored on the card
    M.openVaultPicker();
    await T.waitFor('#vpQ');
    await add('long', 'Long');
    const lc = M.board.cards.find(x => x.type === 'vaultNote' && x.title === 'Long');
    if (lc?.type !== 'vaultNote') throw new Error('the long note was not added');
    const el = () => T.el(`[data-id="${lc.id}"]`),
      words = () => el().textContent ?? '';
    T.click(`[data-id="${lc.id}"] .vn-flip`);
    await T.until(() => !!el().querySelector('.vn-ex'));
    const side = lc.side === 'back' && !!el().querySelector('.vn-ex'),
      beforeFull = !words().includes('ZZ-END');
    T.click(`[data-id="${lc.id}"] [data-act="vn-full"]`);
    await T.until(() => words().includes('ZZ-END'));
    const fullShown = words().includes('ZZ-END'),
      fullSaved = JSON.stringify(M.board).includes('ZZ-END');
    T.click(`[data-id="${lc.id}"] [data-act="vn-full"]`);
    await T.until(() => !words().includes('ZZ-END'));
    const lessAgain = !words().includes('ZZ-END');
    M.board.vaultAccess = [];
    await M.refreshVaultNotes();
    const blocked = c?.type === 'vaultNote' && !!c.blocked && !c.excerpt && !c.tags?.length;
    return { ...first, side, beforeFull, fullShown, fullSaved, lessAgain, blocked };
  }, vp);
  await page.evaluate(async () => {
    const v = (await Fenmyr.vaults())[0];
    if (v)
      window.__fenmyr.board.vaultAccess = [{ vault: v.id, folders: [''], ai: false, write: false, writeTo: 'Myra' }];
    // the panel learns of access from the dialog that gives it, which this setup skips; Alt+N waits for the tool
    window.__fenmyr.applyToolbar();
  });
  await page.mouse.click(5, 300);
  await page.keyboard.press('Alt+n');
  await until(t, () => document.getElementById('vaultPick'));
  const altN = await page.evaluate(() => !!document.getElementById('vaultPick'));
  await page.keyboard.press('Escape');
  await until(t, () => !document.getElementById('vaultPick'));
  t.checkAll('vault', {
    names: res.names === '2026-10-20,Cloudberries,East bog,Long,Trip plan',
    title: res.title === 'Trip plan',
    tags: res.tags === 'trip,cloudberries,today',
    shown: res.shown,
    tool: res.tool,
    side: res.side,
    beforeFull: res.beforeFull,
    fullShown: res.fullShown,
    fullNotSaved: !res.fullSaved,
    lessAgain: res.lessAgain,
    blocked: res.blocked,
    altN,
  });
}

// Myra reads vault notes only with the grant's switch on and the vault added under “Myra sees” for that question; only allowed folders; and she says what she read
async function vaultAI(t: Smoke) {
  const { page, data } = t,
    promptNow = () => fs.readFileSync(path.join(data, 'prompt.txt'), 'utf8');
  const chip = await page.evaluate(async () => {
    const M = window.__fenmyr,
      v = (await Fenmyr.vaults())[0];
    if (!v) throw new Error('no vault');
    M.board.vaultAccess = [{ vault: v.id, folders: ['Projects'], ai: false, write: false, writeTo: 'Myra' }];
    M.applyToolbar();
    const hiddenWhenOff = !document.querySelector('#mcSees [data-chip="vault"]');
    M.board.vaultAccess = [{ vault: v.id, folders: ['Projects'], ai: true, write: false, writeTo: 'Myra' }];
    M.applyToolbar();
    const shown = !!document.querySelector('#mcSees [data-chip="vault"]');
    await M.ask('what do I know about cloudberries?');
    return { hiddenWhenOff, shown };
  });
  const before = promptNow(),
    withoutChip =
      !before.includes('dries out by August') &&
      !before.includes('FROM THEIR OBSIDIAN VAULT') &&
      before.includes('did not ask you to this time');
  const ticked = await page.evaluate(async () => {
    const T = window.__t,
      M = window.__fenmyr;
    T.click('#mcSees [data-chip="vault"]');
    const on = !T.el('#mcSees [data-chip="vault"]').classList.contains('out');
    await M.ask('what do I know about cloudberries?');
    await T.until(() => (document.body.textContent ?? '').includes('I read 2 notes from your vault'));
    return {
      on,
      said: (document.body.textContent ?? '').includes('I read 2 notes from your vault'),
      reset: T.el('#mcSees [data-chip="vault"]').classList.contains('out'),
    };
  });
  const p = promptNow(),
    withChip =
      p.includes('FROM THEIR OBSIDIAN VAULT') &&
      p.includes('dries out by August') &&
      p.includes('Pack boots') &&
      !p.includes('Cloudberries ripen from amber') &&
      !p.includes('Nobody should read this') &&
      !p.includes('Dear diary');
  // notes she lists become cards, but only ones she was given
  const cards = await page.evaluate(async () => {
    const M = window.__fenmyr,
      v = (await Fenmyr.vaults())[0];
    if (!v) throw new Error('no vault');
    const n = M.board.cards.filter(c => c.type === 'vaultNote').length;
    await M.applyMyra(
      {
        say: 'ok',
        vaultNotes: [
          { vault: v.name, path: 'Projects/Bog Notes/East bog.md' },
          { vault: v.name, path: 'Private/Diary.md' },
        ],
      },
      'q',
      {
        asked: true,
        used: [
          {
            vault: v.name,
            vaultId: v.id,
            rel: 'Projects/Bog Notes/East bog.md',
            title: 'East bog',
            tags: ['place'],
            props: [],
            excerpt: 'x',
            text: 'x',
          },
        ],
      },
    );
    const now = M.board.cards.filter(c => c.type === 'vaultNote').length;
    M.board.vaultAccess = [];
    M.applyToolbar();
    return now - n;
  });
  t.checkAll('vaultAI', {
    chipHiddenWhenOff: chip.hiddenWhenOff,
    chipShown: chip.shown,
    withoutChip,
    chipOn: ticked.on,
    withChip,
    said: ticked.said,
    chipReset: ticked.reset,
    oneCard: cards === 1,
  });
}

// asking for tasks: the app collects the unfinished ones (narrowed to the request's names, sub-tasks kept, due date
// read) and says what it used; Myra's kanban with cards in its columns is built from her reply
async function vaultTasks(t: Smoke) {
  const { page, data } = t,
    vp = path.join(data, 'vault'),
    promptNow = () => fs.readFileSync(path.join(data, 'prompt.txt'), 'utf8');
  fs.writeFileSync(
    path.join(vp, 'Projects/Gifts.md'),
    [
      '# Gifts',
      '- [x] Order the wrapping paper',
      '- [ ] Buy a gift for Ruth 📅 2026-12-20',
      '  - [x] Pick a shop',
      '  - [ ] Wrap it',
      '- [/] Card for Max',
      '- [ ] Unrelated chore',
    ].join('\n'),
  );
  // Myra may read the Projects folder, and the vault is added for one question
  const askTasks = (q: string, answer: string) =>
    page.evaluate(
      async ([q, answer]) => {
        const T = window.__t,
          M = window.__fenmyr,
          v = (await Fenmyr.vaults())[0];
        if (!v) throw new Error('no vault');
        M.board.vaultAccess = [{ vault: v.id, folders: ['Projects'], ai: true, write: false, writeTo: 'Myra' }];
        M.applyToolbar();
        T.click('#mcSees [data-chip="vault"]');
        await M.ask(q);
        await T.until(() => new RegExp(answer).test(document.body.textContent ?? ''));
        return document.body.textContent ?? '';
      },
      [q, answer] as const,
    );
  const said = /I used 2 unfinished tasks from 1 note in your vault \(\d+ open in all/.test(
      await askTasks(
        'take all my tasks that are not completed and add a kanban board for the xmas/ruth/max ones',
        'I used 2 unfinished tasks from 1 note in your vault',
      ),
    ),
    p = promptNow(),
    prompt =
      p.includes('THEIR UNFINISHED TASKS') &&
      p.includes('Buy a gift for Ruth') &&
      p.includes('due 2026-12-20') &&
      p.includes('[x] Pick a shop') &&
      p.includes('Card for Max (in progress)') &&
      !p.includes('Unrelated chore') &&
      !p.includes('Order the wrapping paper');
  const kanban = await page.evaluate(async () => {
    const M = window.__fenmyr,
      b = M.board;
    await M.applyMyra({
      say: 'ok',
      collections: [{ name: 'Xmas gifts', kanban: true, columns: ['Ruth', 'Max'], x: 0, y: 900 }],
      add: [
        {
          type: 'checklist',
          title: 'Buy a gift for Ruth',
          items: ['Pick a shop', { t: 'Wrap it', done: true }],
          due: '2026-12-20',
          in: 'Xmas gifts',
          column: 'Ruth',
        },
        { type: 'checklist', title: 'Card for Max', items: ['Write it'], in: 'Xmas gifts', column: 'Max' },
      ],
    });
    const k = b.cards.find(c => c.type === 'collection' && c.name === 'Xmas gifts');
    if (k?.type !== 'collection') return { made: false, columns: false, sub: false, due: false };
    const [a, c] = k.kids.map(id => b.cards.find(x => x.id === id));
    if (a?.type !== 'checklist' || !c) return { made: true, columns: false, sub: false, due: false };
    return {
      made: k.kanban === true && k.colNames?.join() === 'Ruth,Max',
      columns: k.colOf?.[a.id] === 0 && k.colOf?.[c.id] === 1,
      sub: a.items?.length === 2 && a.items[1]?.done === true && a.items[0]?.done === false,
      due: a.due === '2026-12-20' && !!document.querySelector(`[data-id="${a.id}"] .due`),
    };
  });
  const nothing = /found none that match your words/.test(
    await askTasks('list my unfinished tasks about the moon landing', 'found none that match your words'),
  );
  // written at once, since Settings reads who uses a vault from the saved boards, and draws it once
  await page.evaluate(async () => {
    const M = window.__fenmyr;
    M.board.vaultAccess = [];
    M.applyToolbar();
    await Fenmyr.save(M.board);
  });
  t.checkAll('vaultTasks', {
    said,
    prompt,
    kanbanMade: kanban.made,
    kanbanColumns: kanban.columns,
    kanbanSub: kanban.sub,
    kanbanDue: kanban.due,
    nothing,
    noEmptyBoard: promptNow().includes('Do not build, fill or empty any board'),
  });
  // Settings → Connections → Obsidian vaults: the three steps, who reads each vault (nothing yet, then a board with AI reading), and the Give access… list that opens the access dialog
  const access = await page.evaluate(async () => {
    const T = window.__t,
      click = (sel: string) => document.querySelector<HTMLElement>(sel)?.click(),
      text = (sel: string) => document.querySelector(sel)?.textContent ?? '';
    click('#gearBtn');
    await T.until(() => T.el('#settings').classList.contains('on'));
    click('#setTabs [data-tab="connections"]');
    // the rows say who reads each vault once the boards have been looked through
    await T.until(
      () =>
        document.querySelector('.vr-steps li') &&
        text('.vrow .vr-use').includes('Not used by anything yet') &&
        document.querySelector('.vrow [data-vb="access"].hot'),
    );
    const steps = document.querySelectorAll('.vr-steps li').length,
      unused = text('.vrow .vr-use').includes('Not used by anything yet'),
      hot = !!document.querySelector('.vrow [data-vb="access"].hot');
    const M = window.__fenmyr,
      v = (await Fenmyr.vaults())[0];
    if (!v) return { steps, unused, hot, reads: false, aiShown: false, picker: false, dialog: false };
    M.board.vaultAccess = [{ vault: v.id, folders: ['Projects'], ai: true, write: false, writeTo: 'Myra' }];
    await Fenmyr.save(M.board);
    document.dispatchEvent(new Event('fenmyr:vault-use'));
    await T.until(() => {
      const chip = text('.vrow .vr-chip');
      return chip.includes(M.board.name) && chip.includes('AI reading on');
    });
    const chip = text('.vrow .vr-chip'),
      reads = chip.includes(M.board.name),
      aiShown = chip.includes('AI reading on'),
      cooled = !document.querySelector('.vrow [data-vb="access"].hot');
    click('.vrow [data-vb="access"]');
    await T.until(() => document.querySelector('#vaultWho .vp-row'));
    const picker = !!document.querySelector('#vaultWho') && text('#vaultWho').includes(M.board.name);
    click('#vaultWho .vp-row');
    await T.until(() => text('.vdlg h3') === 'Vault access');
    const dialog = text('.vdlg h3') === 'Vault access' && text('.vdlg .set-note').includes(M.board.name);
    click('#vaNo');
    await T.until(() => !document.querySelector('.vdlg'));
    M.board.vaultAccess = [];
    await Fenmyr.save(M.board);
    click('#setClose');
    return { steps, unused, hot, reads, aiShown, cooled, picker, dialog };
  });
  t.checkAll('vaultAccessUx', {
    steps: access.steps === 3,
    unused: access.unused,
    hotWhenUnused: access.hot,
    reads: access.reads,
    aiShown: access.aiShown,
    picker: access.picker,
    opensDialog: access.dialog,
  });
  fs.rmSync(path.join(vp, 'Projects/Gifts.md'));
}
