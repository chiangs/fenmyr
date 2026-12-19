// A process prototype made with an older process kit is offered the app's, under its preview bar, and Update brings it up
// to date. The app runs from a copy whose kit is a version newer than the one the prototype was made with; the prototype
// is set back to the older kit, with an engine file changed and a file the kit doesn't have, all committed. The offer
// shows; a kit file changed and not committed when Update is pressed has it refused, with nothing written, and the offer
// names the file until it is undone. Update then writes the kit's files, keeps the flow and controls byte for byte,
// removes the stray file, commits nothing, says on the status line that the change is in the git bar, and the offer goes.
// Opening another prototype hides the offer, and opening this one again draws it at once. Opening it, and a refused
// update, draw the preview once.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readKit } from '../src/host/kitPlan.ts';
import { launch, ROOT } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

// a folder the app runs from that is this build in all but its kit, which is a version newer
function newerKitApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-app-kit-'));
  for (const item of ['web', 'assets', 'package.json']) fs.symlinkSync(path.join(ROOT, item), path.join(dir, item));
  fs.mkdirSync(path.join(dir, 'dist'));
  for (const item of fs.readdirSync(path.join(ROOT, 'dist')))
    if (item !== 'kit') fs.symlinkSync(path.join(ROOT, 'dist', item), path.join(dir, 'dist', item));
  const kit = path.join(dir, 'dist', 'kit', 'process');
  fs.cpSync(path.join(ROOT, 'dist', 'kit'), path.join(dir, 'dist', 'kit'), { recursive: true });
  const stamp = JSON.parse(fs.readFileSync(path.join(kit, 'kit.json'), 'utf8'));
  const older = Number(stamp.v);
  fs.writeFileSync(path.join(kit, 'kit.json'), `${JSON.stringify({ ...stamp, v: older + 1 })}\n`);
  return { dir, kit: readKit(kit), older };
}

const { work, repo } = freshRepo('fenmyr-kit-update-');
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, ...a])
    .toString()
    .trim();
git('config', 'user.name', 'Ann');
git('config', 'user.email', 'ann@example.com');
const app = newerKitApp();
const fixture = fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8');
const TWEAKS = '{\n  "limit": { "kind": "number", "label": "Limit", "value": 7 }\n}\n';
const OFFER = 'A newer process engine is ready. Its figures may change.';

const l = await launch({ dir: app.dir });
const { page } = l;
const offer = page.locator('#pr-preview .pv-kit');
const update = offer.locator('[data-kit="update"]');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const offerSays = () => offer.evaluate((el: HTMLElement) => (el.hidden ? '' : (el.textContent ?? '')));

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  const [proto, screens] = await page.evaluate(
    repo =>
      Promise.all([
        window.Fenmyr.protoCreate({ root: repo, name: 'Expense', stack: 'react', kind: 'process' }),
        window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' }),
      ]),
    repo,
  );
  const at = (p: string) => path.join(repo, proto.dir, p);
  const read = (p: string) => fs.readFileSync(at(p), 'utf8');
  // the prototype as an older kit made it
  fs.writeFileSync(at('src/flow.json'), fixture);
  fs.writeFileSync(at('src/tweaks.json'), TWEAKS);
  fs.writeFileSync(at('src/kit.json'), `${JSON.stringify({ v: app.older })}\n`);
  fs.appendFileSync(at('src/engine/flow.ts'), '\n// as an older kit had it\n');
  fs.writeFileSync(at('src/engine/retired.ts'), 'export const retired = true;\n');
  git('add', '-A');
  git('commit', '-qm', 'Expense and Checkout');
  await page.evaluate(
    async ({ proto, screens }) => {
      const board = { folder: 'pf', kind: 'prototype' as const, cards: [], wires: [], tray: [] };
      await window.Fenmyr.save({ ...board, id: 'pe', name: 'Expense', proto });
      await window.Fenmyr.save({ ...board, id: 'pc', name: 'Checkout', proto: screens });
      await window.__fenmyr.refreshBoards();
      // Opening a prototype reads its repo for the git bar, and each read reads the offer again. Git answers 40 ms late,
      // as on a busy runner, so those reads are still on their way when the offer first shows: without a wait for them,
      // the offer is read again after the kit file below is changed and loses its Update button before the press.
      const real = window.Fenmyr.gitStatus;
      window.Fenmyr.gitStatus = path =>
        real(path).then(s => new Promise<typeof s>(done => setTimeout(() => done(s), 40)));
      // each time the preview is drawn, its offer is made anew
      Reflect.set(window, '__kitBands', 0);
      new MutationObserver(records => {
        for (const r of records)
          for (const n of r.addedNodes)
            if (n instanceof HTMLElement && n.matches('.pv-kit'))
              Reflect.set(window, '__kitBands', Number(Reflect.get(window, '__kitBands')) + 1);
      }).observe(document.getElementById('pr-preview') ?? document.body, { childList: true, subtree: true });
      await window.__fenmyr.openBoard('pe');
    },
    { proto, screens },
  );
  const bands = () => page.evaluate(() => Number(Reflect.get(window, '__kitBands')));

  await until(async () => (await offerSays()) === `${OFFER}Update`, 'the offer shows with its Update button');
  // what opening started has landed, so the offer isn't read again between the change below and the press
  await quiet(page);
  assert.strictEqual(await bands(), 1, 'opening the prototype draws its preview, and so the offer, once');

  // a kit file changed after the offer was read: Update is refused, nothing is written, and the offer names the file
  fs.appendFileSync(at('src/views/Walk.tsx'), '\n// mine\n');
  const walk = read('src/views/Walk.tsx');
  await update.click();
  await until(
    async () => (await offerSays()).includes('src/views/Walk.tsx has changes that aren’t committed'),
    'the offer names the changed file',
  );
  assert.strictEqual(await bands(), 1, 'a refused update leaves the preview as it was drawn');
  assert.strictEqual(await update.count(), 0, 'no Update while a kit file has changes');
  assert.match(await page.locator('#mcStatusSay').innerText(), /Commit or undo them first/);
  assert.strictEqual(read('src/views/Walk.tsx'), walk, 'the changed file is as it was');
  assert.ok(fs.existsSync(at('src/engine/retired.ts')), 'the stray file is still there');
  assert.strictEqual(JSON.parse(read('src/kit.json')).v, app.older, 'kit.json is as it was');
  const refused = await page.evaluate(
    ({ root, dir }) =>
      window.Fenmyr.protoKitUpdate({ root, dir }).then(
        () => '',
        (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'no code'),
      ),
    { root: repo, dir: proto.dir },
  );
  assert.strictEqual(refused, 'refused', 'the host refuses the update with a code');

  // undone, the offer is back as Refresh reads the files again
  git('checkout', '--', `${proto.dir}/src/views/Walk.tsx`);
  await page.click('[data-pv="refresh"]');
  await until(async () => (await offerSays()) === `${OFFER}Update`, 'the offer is back once the change is undone');

  // another prototype has no offer, and this one's is drawn at once when it is opened again
  await page.evaluate(() => window.__fenmyr.openBoard('pc'));
  await until(async () => (await page.locator('#pr-preview [data-pv="refresh"]').count()) === 1, 'Checkout opens');
  assert.strictEqual(await offer.count(), 0, 'a screens prototype has no offer');
  const drawnHidden = await page.evaluate(async () => {
    const seen: boolean[] = [];
    const watch = new MutationObserver(records => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement && n.matches('.pv-kit')) seen.push(n.hidden === true);
    });
    watch.observe(document.getElementById('pr-preview') ?? document.body, { childList: true, subtree: true });
    await window.__fenmyr.openBoard('pe');
    watch.disconnect();
    return seen;
  });
  assert.ok(drawnHidden.length > 0, 'the preview is drawn again');
  assert.ok(!drawnHidden.includes(true), 'the offer is drawn showing, not hidden until the host answers');

  const flow = read('src/flow.json');
  await update.click();
  await until(async () => (await offerSays()) === '', 'the offer goes once the kit is updated');
  for (const [p, text] of Object.entries(app.kit))
    if (p !== 'src/flow.json' && p !== 'src/tweaks.json') assert.strictEqual(read(p), text, `${p} is the kit's`);
  assert.strictEqual(read('src/flow.json'), flow, 'the flow is kept byte for byte');
  assert.strictEqual(read('src/tweaks.json'), TWEAKS, 'the controls are kept byte for byte');
  assert.ok(!fs.existsSync(at('src/engine/retired.ts')), 'the file the kit no longer has is removed');
  assert.match(await page.locator('#mcStatusSay').innerText(), /in the git bar/);
  const changed = git('status', '--porcelain', '--', proto.dir);
  assert.match(changed, /src\/engine\/flow\.ts/, 'the change is left to commit');
  assert.match(changed, /src\/engine\/retired\.ts/);
  assert.doesNotMatch(changed, /flow\.json|tweaks\.json/);
  await until(
    async () => /\d+ files? not committed/.test(await page.locator('#prGit .pg-state').innerText()),
    'the git bar shows the change',
  );
  await page
    .frameLocator('#pr-preview iframe')
    .getByRole('heading', { level: 1, name: 'Expense approval' })
    .waitFor({ timeout: 20000 });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(app.dir, { recursive: true, force: true });
}
