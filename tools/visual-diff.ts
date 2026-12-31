import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { everyOfflineCard } from '../tests/fixtures/boards.ts';
import { appCopy } from '../tests/support/appCopy.ts';
import { launch, ROOT, settle } from '../tests/support/launch.ts';
import { OTHER_BUILD, type PageErrors } from '../tests/support/pageErrors.ts';
import { build, checkout } from '../tests/support/ref.ts';
import { GROUPS, partOf, shotFile } from './visual-groups.ts';
import { openPrototype, removeProtoFolders } from './visual-proto.ts';

const FROZEN_MOTION =
  '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';
const HIDDEN_RANDOM_CANVASES = 'canvas { visibility: hidden !important; }';
const HIDDEN_UPDATE_STATE = '#suSub, #upBar { visibility: hidden !important; }';
const HIDDEN_TIMED_BUBBLE = '#mBubble { visibility: hidden !important; }';
const STRAY_PIXELS = 60;
// scaled card edges land a pixel apart from run to run at this zoom; same code measured 900 to 1,600, a layout change 268,000
const STRAY_PIXELS_SCALED: Record<string, number> = {
  'zoom-out.png': 3000,
};
const CHANNEL_TOLERANCE = 2;

// The tiles first drawn at start-up keep their rounded-corner anti-aliasing from whichever raster they got, and one run in
// four draws a sidebar box 26 px differently with the same layout and colours; a full repaint makes every run draw it alike.
async function repaintAll(page: Page) {
  await page.evaluate(async () => {
    const frames = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    document.body.style.visibility = 'hidden';
    void document.body.offsetHeight;
    await frames();
    document.body.style.visibility = '';
    await frames();
  });
}

// Each group's seconds are printed, so the weights that split the parts (tools/visual-groups.ts) can be checked against them.
async function shoot(side: string, dir: string, out: string, pageErrors?: PageErrors) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const [name, group] of chosen) {
    const started = performance.now();
    const shown = (group.board ?? everyOfflineCard)();
    const as = group.version ? appCopy(group.version, dir) : null;
    const l = await launch({
      dir: as?.dir ?? dir,
      boards: [shown],
      open: shown.id,
      settings: group.settings,
      env: group.env,
      claude: group.claude,
      flags: group.flags,
      pageErrors,
    });
    const width = group.phone ? 600 : group.width;
    if (width) {
      await l.app.evaluate(({ BrowserWindow }, w) => {
        const [win] = BrowserWindow.getAllWindows();
        if (!win) throw new Error('no window');
        win.setSize(w, 900);
      }, width);
      await settle(l.page);
    }
    if (group.proto) await openPrototype(l.page);
    await l.page.addStyleTag({
      content: FROZEN_MOTION + HIDDEN_RANDOM_CANVASES + HIDDEN_UPDATE_STATE + HIDDEN_TIMED_BUBBLE,
    });
    await repaintAll(l.page);
    for (const [state, step] of group.states) {
      await step(l.page);
      await settle(l.page, 500);
      await l.page.screenshot({ path: path.join(out, shotFile(name, state)) });
    }
    // a window that still records asks before it closes, and a base built before that question has no way to discard
    await l.page.evaluate(() => window.__fenmyr.discardRecordings?.());
    await l.close().catch((e: unknown) => {
      throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    });
    as?.remove();
    console.log(`shot  ${side}  ${name.padEnd(24)} ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
}

async function compare(page: Page, a: string, b: string, diff: string) {
  const url = (f: string) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const r = await page.evaluate(
    async ([ua, ub, tolerance]) => {
      const img = (u: string) =>
        new Promise<HTMLImageElement>(ok => {
          const i = new Image();
          i.onload = () => ok(i);
          i.src = u;
        });
      const [ia, ib] = await Promise.all([img(ua), img(ub)]);
      if (ia.width !== ib.width || ia.height !== ib.height) return { changed: -1, total: 0, png: '' };
      const ctx = (c: OffscreenCanvas) => {
        const x = c.getContext('2d');
        if (!x) throw new Error('no 2d canvas');
        return x;
      };
      const pix = (i: HTMLImageElement) => {
        const x = ctx(new OffscreenCanvas(i.width, i.height));
        x.drawImage(i, 0, 0);
        return x.getImageData(0, 0, i.width, i.height);
      };
      const da = pix(ia),
        db = pix(ib),
        out = new ImageData(ia.width, ia.height);
      const at = (img: ImageData, i: number) => img.data[i] ?? 0;
      let changed = 0;
      for (let p = 0; p < da.data.length; p += 4) {
        const d = Math.max(
          Math.abs(at(da, p) - at(db, p)),
          Math.abs(at(da, p + 1) - at(db, p + 1)),
          Math.abs(at(da, p + 2) - at(db, p + 2)),
        );
        const hit = d > tolerance;
        if (hit) changed++;
        out.data.set(hit ? [255, 0, 80, 255] : [at(da, p), at(da, p + 1), at(da, p + 2), 60], p);
      }
      if (!changed) return { changed, total: da.data.length / 4, png: '' };
      const c = new OffscreenCanvas(ia.width, ia.height);
      ctx(c).putImageData(out, 0, 0);
      const blob = await c.convertToBlob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const n of bytes) s += String.fromCharCode(n);
      return { changed, total: da.data.length / 4, png: btoa(s) };
    },
    [url(a), url(b), CHANNEL_TOLERANCE] as const,
  );
  if (r.png) fs.writeFileSync(diff, Buffer.from(r.png, 'base64'));
  return r;
}

const hasRef = (r: string) => {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', r], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
// node tools/visual-diff.ts [ref] [--shard i/n]: --shard shoots, compares and reports only the groups in part i of n
const args = process.argv.slice(2);
const shardAt = args.indexOf('--shard');
const shard = shardAt < 0 ? null : (args.splice(shardAt, 2)[1] ?? '');
const ref = args[0] ?? (hasRef('origin/main') ? 'origin/main' : 'main');
const part = shard === null ? null : partOf(shard);
const chosen = Object.entries(GROUPS).filter(([n]) => part === null || part.tests.includes(n));
if (part)
  console.log(
    `part ${shard}: ${part.tests.length} groups, weighed at ${Math.round(part.seconds)} s a side: ${part.tests.join(' ')}`,
  );
const out = process.env.VISUAL_OUT ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-visual-'));
const refOut = path.join(out, 'ref');
const cacheDir = process.env.VISUAL_REF_CACHE;
const wanted = [...new Set(chosen.flatMap(([n, g]) => g.states.map(([s]) => shotFile(n, s))))].sort();
const refCommit = execFileSync('git', ['rev-parse', ref], { cwd: ROOT, encoding: 'utf8' }).trim();
const COMMIT_FILE = 'commit';
// A cache is used only when it holds the base's commit and exactly the states this run shoots, never a partial set.
const cacheHolds = (dir: string) => {
  try {
    if (fs.readFileSync(path.join(dir, COMMIT_FILE), 'utf8').trim() !== refCommit) return false;
    const have = fs
      .readdirSync(dir)
      .filter(f => f.endsWith('.png'))
      .sort();
    return have.length === wanted.length && have.every((f, i) => f === wanted[i]);
  } catch {
    return false;
  }
};
const cached = cacheDir !== undefined && cacheHolds(cacheDir);
let base: ReturnType<typeof checkout> | undefined;
try {
  if (cacheDir && cached) {
    build(ROOT);
    fs.rmSync(refOut, { recursive: true, force: true });
    fs.cpSync(cacheDir, refOut, { recursive: true });
    fs.rmSync(path.join(refOut, COMMIT_FILE));
  } else {
    base = checkout(ref);
    await shoot('base', base.dir, refOut, OTHER_BUILD);
    if (cacheDir) {
      fs.rmSync(cacheDir, { recursive: true, force: true });
      fs.cpSync(refOut, cacheDir, { recursive: true });
      fs.writeFileSync(path.join(cacheDir, COMMIT_FILE), `${refCommit}\n`);
    }
  }
  if (cacheDir)
    console.log(`base: ${cached ? 'from cache' : 'shot'}, ${wanted.length} states${cached ? '' : ', saved to cache'}`);
  await shoot('head', ROOT, path.join(out, 'head'));
} finally {
  base?.remove();
  removeProtoFolders();
}
// States a branch changes on purpose, each with the reason, in tools/visual-expected.json. The file is reviewed in the
// PR like code; an entry whose state no longer differs is reported so it can be removed.
const expected: Record<string, string> = (() => {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'visual-expected.json'), 'utf8'));
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'));
})();
const judge = await launch({ boards: [everyOfflineCard()], open: 'every' });
let failed = 0,
  meant = 0;
for (const f of wanted) {
  const r = await compare(judge.page, path.join(out, 'ref', f), path.join(out, 'head', f), path.join(out, `diff-${f}`));
  const allowed = Number(process.env.VISUAL_ALLOW_PIXELS) || (STRAY_PIXELS_SCALED[f] ?? STRAY_PIXELS);
  const ok = r.changed >= 0 && r.changed <= allowed,
    name = f.replace('.png', ''),
    why = expected[name];
  if (!ok && !why) failed++;
  if (!ok && why) meant++;
  const verdict = ok ? (why ? 'stale' : 'same') : why ? 'meant' : 'DIFF';
  const note = why ? `  (${ok ? 'listed in tools/visual-expected.json but unchanged: remove it' : why})` : '';
  console.log(`${verdict}  ${name.padEnd(20)} ${r.changed < 0 ? 'size changed' : `${r.changed} px`}${note}`);
}
await judge.close();
const inPart = shard === null ? '' : ` in part ${shard}`;
console.log(
  `${failed ? 'VISUAL CHANGED' : 'VISUAL SAME'}: ${failed} of ${wanted.length} states${inPart} differ from ${ref} unexpectedly, ${meant} as listed in tools/visual-expected.json. Screenshots in ${out}`,
);
process.exit(failed ? 1 : 0);
