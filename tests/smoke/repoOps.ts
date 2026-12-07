import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Smoke } from './kit.ts';

// The bridge operations for repos and prototypes, each called once against a throwaway repo: what they answer, and
// that a wrong request is refused in words. Keeping a branch pushes it to a bare repo on this machine; a package name
// npm wouldn't take and a GitHub repo with a bad name or folder are refused before npm or gh is run. Signing in, the
// install itself and the GitHub repo need the network or a person, and have tests of their own. The builder has its own
// group, in builder.ts.
export async function repoOps(t: Smoke) {
  const { page, data } = t;
  const repo = path.join(data, 'smoke-repo'),
    other = path.join(data, 'smoke-other'),
    keep = path.join(data, 'smoke-keep'),
    bare = path.join(data, 'smoke-bare.git');
  for (const d of [repo, other, keep]) fs.mkdirSync(d, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', bare]);
  execFileSync('git', ['-C', keep, 'init', '-q']);
  execFileSync('git', ['-C', keep, 'remote', 'add', 'origin', bare]);
  const r = await page.evaluate(
    async ({ repo, other, keep }) => {
      const F = window.Fenmyr,
        refused = (p: Promise<unknown>) =>
          p.then(
            () => '',
            e => (e instanceof Error ? e.message : String(e)),
          );
      const folder = await F.gitStatus(repo);
      const made = await F.gitInit(repo);
      await F.gitInit(other);
      const named = await F.gitSetIdentity({
        path: repo,
        name: 'Smoke',
        email: 'smoke@example.com',
        everywhere: false,
      });
      await F.gitSetIdentity({ path: other, name: 'Smoke', email: 'smoke@example.com', everywhere: false });
      const everywhere = await F.gitSetGlobalIdentity('Smoke', 'smoke@example.com');
      const setup = await F.gitSetup();
      const gh = await F.ghStatus();
      const pm = await F.packageManager();
      const proto = await F.protoCreate({ root: repo, name: 'Smoke flow', stack: 'react' });
      const files = await F.protoFiles({ root: repo, dir: proto.dir });
      const app = await F.protoRead({ root: repo, dir: proto.dir, file: 'src/App.tsx' });
      const outside = await refused(F.protoRead({ root: repo, dir: proto.dir, file: '../../.git/config' }));
      await F.protoWriteTweaks({
        root: repo,
        dir: proto.dir,
        json: '{"size":{"kind":"number","label":"Size","value":3}}',
      });
      const tweaks = await F.protoRead({ root: repo, dir: proto.dir, file: 'src/tweaks.json' });
      const found = await F.protoFind({ root: repo });
      const exists = await F.protoExists({ root: repo, dir: proto.dir });
      const noModule = await F.protoModule({ root: repo, file: 'left-pad/index.js' });
      const committed = await F.gitCommit({ root: repo, dir: proto.dir, message: 'Smoke flow' });
      const head = committed.kind === 'repo' ? (committed.head ?? '') : '';
      const atCommit = await F.protoAtCommit({ root: repo, dir: proto.dir, commit: head });
      const notCommit = await refused(F.protoAtCommit({ root: repo, dir: proto.dir, commit: 'HEAD~1; rm -rf /' }));
      const last = await F.protoLastChange({ root: repo, dir: proto.dir });
      const fetched = await F.gitFetch({ root: repo, account: '' });
      const noPush = await refused(F.gitPush({ root: repo, account: '' }));
      const noPull = await refused(F.gitPull({ root: repo, account: '' }));
      const copied = await F.protoCopy({ fromRoot: repo, dir: proto.dir, toRoot: other });
      const renamed = await F.protoRename({ root: repo, dir: proto.dir, name: 'Smoke renamed' });
      const restored = await F.protoRestore({ root: repo, dir: 'prototypes/gone', name: 'Gone', stack: 'html' });
      const picture = await F.captureArea({ x: 0, y: 0, w: 40, h: 30 });
      const badPackage = await refused(
        F.protoInstall({ root: repo, packages: ['left-pad', '--ignore-scripts=false'] }),
      );
      const noPackage = await refused(F.protoInstall({ root: repo, packages: [] }));
      const relativeFolder = await refused(
        F.ghRepoCreate({ path: 'relative/folder', account: 'nobody', name: 'fine-name', private: true }),
      );
      const badRepoName = await refused(
        F.ghRepoCreate({ path: repo, account: 'nobody', name: 'bad name!', private: true }),
      );
      await F.gitSetIdentity({ path: keep, name: 'Smoke', email: 'smoke@example.com', everywhere: false });
      const mine = await F.protoCreate({ root: keep, name: 'Smoke keep', stack: 'html' });
      await F.gitCommit({ root: keep, dir: mine.dir, message: 'Smoke keep' });
      const notOurs = await refused(F.gitKeepMine({ root: keep, account: '', branch: 'main' }));
      const kept = await F.gitKeepMine({ root: keep, account: '', branch: 'prototype/smoke-keep' });
      return {
        folder: folder.kind,
        made: made.kind === 'repo' && made.head === null,
        named: named.kind === 'repo' && named.identity.email === 'smoke@example.com',
        everywhere: everywhere.email,
        setup: setup.git,
        gh: gh.kind,
        pm: pm === null || typeof pm === 'string',
        dir: proto.dir,
        files,
        app: /export function App/.test(app),
        outside,
        tweaks: JSON.parse(tweaks).size.value,
        found,
        exists,
        noModule,
        head: /^[0-9a-f]{40}$/.test(head),
        atCommit: Object.keys(atCommit).sort(),
        notCommit,
        last: last.subject,
        fetched: fetched.kind,
        noPush,
        noPull,
        copied,
        renamed: renamed.dir,
        restored,
        picture: picture.startsWith('data:image/png;base64,'),
        badPackage,
        noPackage,
        relativeFolder,
        badRepoName,
        notOurs,
        kept: kept.kind === 'repo' ? { branch: kept.branch, upstream: kept.upstream, head: kept.head } : null,
      };
    },
    { repo, other, keep },
  );
  const pushed = (() => {
    try {
      return execFileSync('git', ['-C', bare, 'rev-parse', '--verify', 'refs/heads/prototype/smoke-keep'])
        .toString()
        .trim();
    } catch {
      return '';
    }
  })();
  t.checkAll('repoOps', {
    folderIsNotRepo: r.folder === 'folder',
    init: r.made,
    identity: r.named,
    globalIdentity: r.everywhere === 'smoke@example.com',
    gitFound: r.setup,
    ghAnswers: r.gh === 'missing' || r.gh === 'ready',
    packageManager: r.pm,
    created: r.dir === 'prototypes/smoke-flow' && r.files.includes('src/App.tsx') && r.app,
    readStaysInside: /isn't part of this prototype/.test(r.outside),
    tweaksWritten: r.tweaks === 3,
    found: r.found.some(f => f.dir === 'prototypes/smoke-flow' && f.name === 'Smoke flow'),
    exists: r.exists,
    noModule: r.noModule === null,
    committed: r.head,
    atCommit: r.atCommit.includes('src/App.tsx') && r.atCommit.includes('index.html'),
    notACommit: /isn't a commit/.test(r.notCommit),
    lastChange: r.last === 'Smoke flow',
    fetchWithoutGitHub: r.fetched === 'repo',
    pushNeedsGitHub: /GitHub/.test(r.noPush),
    pullNeedsGitHub: /GitHub/.test(r.noPull),
    copied: r.copied.dir === 'prototypes/smoke-flow' && r.copied.files > 0,
    renamed: r.renamed === 'prototypes/smoke-renamed',
    restoredFresh: r.restored === 'fresh',
    capture: r.picture,
    packageNameRefused: /“--ignore-scripts=false” isn't a package name npm accepts/.test(r.badPackage),
    noPackagesRefused: /isn't a package name npm accepts/.test(r.noPackage),
    repoNeedsFullPath: /full path/.test(r.relativeFolder),
    repoNameRefused: /letters, numbers, dots, dashes and underscores/.test(r.badRepoName),
    keepNeedsOurBranch: /isn't a branch name Fenmyr makes/.test(r.notOurs),
    keptMine:
      r.kept?.branch === 'prototype/smoke-keep' &&
      r.kept.upstream === 'origin/prototype/smoke-keep' &&
      !!r.kept.head &&
      pushed === r.kept.head,
  });
}

// A built preview handed to the host comes back at an address of its own, which serves that page and nothing else. The
// host keeps only the newest few, and refuses a page too big to hold.
export async function previewPages(t: Smoke) {
  const { app, page } = t;
  const r = await page.evaluate(async () => {
    const F = window.Fenmyr;
    const first = await F.previewPage({ html: '<p>first</p>' });
    const later = [];
    for (let i = 0; i < 4; i++) later.push(await F.previewPage({ html: `<p>later ${i}</p>` }));
    const tooBig = await F.previewPage({ html: 'x'.repeat(16 * 1024 * 1024 + 1) }).then(
      () => '',
      e => (e instanceof Error ? e.message : String(e)),
    );
    return { first: first.url, newest: later[3]?.url ?? '', tooBig };
  });
  const served = await app.evaluate(async ({ net }, urls) => {
    const get = async (url: string) => {
      const res = await net.fetch(url);
      return { status: res.status, type: res.headers.get('content-type') ?? '', text: await res.text() };
    };
    return {
      newest: await get(urls.newest),
      dropped: await get(urls.first),
      otherPath: await get(`${urls.newest}x.js`),
      unknown: await get('fenmyrpreview://not-a-token/'),
    };
  }, r);
  t.checkAll('previewPages', {
    ownAddress: /^fenmyrpreview:\/\/[0-9a-f-]{36}\/$/.test(r.newest) && r.newest !== r.first,
    served: served.newest.status === 200 && served.newest.text === '<p>later 3</p>',
    asHTML: served.newest.type.startsWith('text/html'),
    oldestDropped: served.dropped.status === 404,
    nothingElse: served.otherPath.status === 404 && served.unknown.status === 404,
    tooBig: /too big/.test(r.tooBig),
  });
}
