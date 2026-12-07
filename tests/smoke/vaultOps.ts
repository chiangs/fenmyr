import fs from 'node:fs';
import path from 'node:path';
import type { Smoke } from './kit.ts';

// The vault operations, each called straight on a copy of the sample vault: the folder dialog turned away and then
// answered, the vault's folders and note count, a search and a list by words, one note read (with the address that opens it
// in Obsidian, and refused when it is private or outside the folders given), its unfinished tasks, and the vault taken
// away again.
export async function vaultOps(t: Smoke) {
  const { page, app, data } = t,
    vp = path.join(data, 'vault-ops');
  fs.cpSync(path.join(import.meta.dirname, '..', 'sample-vault'), vp, { recursive: true });
  fs.writeFileSync(
    path.join(vp, 'Projects/Chores.md'),
    [
      '# Chores',
      '- [ ] Mend the net 📅 2026-12-20',
      '  - [x] Find the needle',
      '  - [ ] Thread it',
      '- [x] Sweep',
    ].join('\n'),
  );
  const answers = (folder: string | null) =>
    app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () =>
        folder ? { canceled: false, filePaths: [folder] } : { canceled: true, filePaths: [] };
    }, folder);
  await answers(null);
  const turnedAway = await page.evaluate(() => Fenmyr.vaultPick());
  await answers(vp);
  const r = await page.evaluate(async () => {
    const refused = (p: Promise<unknown>) =>
        p.then(
          () => '',
          e => (e instanceof Error ? e.message : String(e)),
        ),
      all = [''];
    const picked = await Fenmyr.vaultPick(),
      v = await Fenmyr.vaultAdd(picked ?? ''),
      scan = await Fenmyr.vaultScan(v.id),
      found = await Fenmyr.vaultSearch(v.id, all, 'cloudberries'),
      listed = await Fenmyr.vaultNotes(v.id, all, 'trip'),
      note = await Fenmyr.vaultNote(v.id, 'Projects/Bog Notes/Trip plan.md', all),
      secret = await refused(Fenmyr.vaultNote(v.id, 'Ideas/Secret.md', all)),
      outside = await refused(Fenmyr.vaultNote(v.id, 'Projects/Bog Notes/Trip plan.md', ['Reading'])),
      tasks = await Fenmyr.vaultTasks(v.id, all, 'mend net'),
      removed = await Fenmyr.vaultRemove(v.id),
      still = (await Fenmyr.vaults()).some(x => x.id === v.id),
      scanGone = await refused(Fenmyr.vaultScan(v.id));
    return { picked, scan, found, listed, note, secret, outside, tasks, removed, still, scanGone };
  });
  const task = r.tasks.tasks[0];
  t.checkAll('vaultOps', {
    pickTurnedAway: turnedAway === null,
    pickAnswered: r.picked === vp,
    scan:
      r.scan.notes === 7 &&
      r.scan.folders.includes('Projects/Bog Notes') &&
      !r.scan.folders.some(f => f.startsWith('.')),
    search: r.found.some(h => h.rel === 'Reading/Cloudberries.md') && !r.found.some(h => h.rel === 'Ideas/Secret.md'),
    list: r.listed.map(n => n.rel).join() === 'Projects/Bog Notes/Trip plan.md',
    note:
      r.note.title === 'Trip plan' &&
      r.note.tags.join() === 'trip,cloudberries,today' &&
      r.note.url.endsWith('&file=Projects%2FBog%20Notes%2FTrip%20plan') &&
      r.note.url.startsWith('obsidian://open?vault='),
    privateBlocked: r.secret === 'blocked',
    outsideBlocked: r.outside === 'blocked',
    tasks:
      r.tasks.tasks.length === 1 &&
      task?.title === 'Chores' &&
      task.due === '2026-12-20' &&
      task.kids.map(k => `${k.t}:${k.done}`).join() === 'Find the needle:true,Thread it:false',
    removed: r.removed === true && !r.still && r.scanGone === 'That vault is not connected.',
  });
}
