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
      // the readings of a process's board said to be right, kept where no build writes them
      const readBackWritten = await F.protoWriteReadBack({ root: repo, dir: proto.dir, yes: ['b2', 'a1'] });
      const readBack = await F.protoReadBack({ root: repo, dir: proto.dir });
      // and the person's own cases with the ends they expect, beside them
      const ownWritten = await F.protoWriteOwnCases({
        root: repo,
        dir: proto.dir,
        json: '[{"id":"own-1","name":"Small","expect":{"end":"paid","name":"Paid"}}]',
      });
      const own = await F.protoOwnCases({ root: repo, dir: proto.dir });
      // a screens prototype has no process kit, so there is nothing to bring up to date
      const kitState = await F.protoKitState({ root: repo, dir: proto.dir });
      const kitUpdate = await refused(F.protoKitUpdate({ root: repo, dir: proto.dir }));
      const found = await F.protoFind({ root: repo });
      const exists = await F.protoExists({ root: repo, dir: proto.dir });
      const noModule = await F.protoModule({ root: repo, file: 'left-pad/index.js' });
      const committed = await F.gitCommit({
        root: repo,
        scope: { kind: 'prototype', dir: proto.dir },
        message: 'Smoke flow',
      });
      const head = committed.kind === 'repo' ? (committed.head ?? '') : '';
      const atCommit = await F.protoAtCommit({ root: repo, dir: proto.dir, commit: head });
      const notCommit = await refused(F.protoAtCommit({ root: repo, dir: proto.dir, commit: 'HEAD~1; rm -rf /' }));
      const onlyThese = await F.protoAtCommit({
        root: repo,
        dir: proto.dir,
        commit: head,
        only: ['src/tweaks.json', 'src/nothing.json'],
      });
      // the controls as a commit had them come back over what stands there now, which only a snapshot may name
      await F.protoWriteTweaks({
        root: repo,
        dir: proto.dir,
        json: '{"size":{"kind":"number","label":"Size","value":9}}',
      });
      const keptBuild = await F.protoKeepBuild({ root: repo, dir: proto.dir, commit: head });
      const keptTweaks = JSON.parse(await F.protoRead({ root: repo, dir: proto.dir, file: 'src/tweaks.json' }));
      const notSnapshot = await refused(F.protoKeepBuild({ root: repo, dir: proto.dir, commit: 'HEAD~1; rm -rf /' }));
      const last = await F.protoLastChange({ root: repo, dir: proto.dir });
      const fetched = await F.gitFetch({ root: repo, account: '' });
      const noPush = await refused(F.gitPush({ root: repo, account: '' }));
      const noPull = await refused(F.gitPull({ root: repo, account: '' }));
      // no GitHub copy, so nothing to read in; a read is recorded only at a commit the repo holds
      const incoming = await F.repoIncoming({ root: repo });
      const readInNotCommit = await refused(F.repoReadIn({ root: repo, commit: 'HEAD; rm -rf /' }));
      const readIn = await F.repoReadIn({ root: repo, commit: head });
      // a prototype and no boards, so nothing of a project is held; a path that isn't a full one is refused
      const holds = await F.repoHolds({ root: repo });
      const holdsNowhere = await refused(F.repoHolds({ root: 'relative/folder' }));
      const copied = await F.protoCopy({ fromRoot: repo, dir: proto.dir, toRoot: other });
      const renamed = await F.protoRename({ root: repo, dir: proto.dir, name: 'Smoke renamed' });
      // no such folder, so nothing reaches this computer's own trash
      const removed = await F.protoRemove({ root: repo, dir: 'prototypes/gone' });
      // no project is linked to it, so nothing of it is trashed
      const notLinked = await refused(F.projectTrash({ root: repo, id: 'no-such-project' }));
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
      // no account by this name is signed in, so GitHub can't be asked
      const visibility = await F.ghRepoVisibility({ owner: 'someone', name: 'some-repo', account: 'nobody-here' });
      // the suggested folder is made and made a repo; the next suggestion passes it over, and making it again is refused
      const suggested = await F.repoSuggest('Smoke project');
      const madeHere = suggested.kind === 'free' ? await F.gitInit(suggested.path, true) : null;
      const makeTaken = suggested.kind === 'free' ? await refused(F.gitInit(suggested.path, true)) : '';
      const next = await F.repoSuggest('Smoke project');
      const nextPath = next.kind === 'free' ? next.path : '';
      // no account by this name is signed in, so GitHub is never asked for a list or a clone
      const listSignedOut = await refused(F.ghRepoList('nobody-here'));
      const cloneBadOwner = await refused(F.ghRepoClone({ owner: '../x', name: 'r', account: '', path: nextPath }));
      const cloneTaken = await refused(
        F.ghRepoClone({ owner: 'someone', name: 'some-repo', account: 'nobody-here', path: repo }),
      );
      const cloneSignedOut = await refused(
        F.ghRepoClone({ owner: 'someone', name: 'some-repo', account: 'nobody-here', path: nextPath }),
      );
      // the same copy with plain git, refused before git is asked, so nothing reaches the network
      const gitCloneBadOwner = await refused(F.gitClone({ owner: '../x', name: 'r', ssh: false, path: nextPath }));
      const gitCloneBadName = await refused(F.gitClone({ owner: 'x', name: 'a b', ssh: true, path: nextPath }));
      const gitCloneTaken = await refused(F.gitClone({ owner: 'x', name: 'some-repo', ssh: false, path: repo }));
      const badOwner = await refused(F.ghRepoVisibility({ owner: '../x', name: 'some-repo', account: 'nobody-here' }));
      // a repo already on GitHub: refused before GitHub is asked, for an owner that isn't one and an account not signed in
      const useBadOwner = await refused(F.ghRepoUse({ path: repo, owner: '../x', name: 'r', account: '' }));
      const useSignedOut = await refused(
        F.ghRepoUse({ path: repo, owner: 'someone', name: 'some-repo', account: 'nobody-here' }),
      );
      await F.gitSetIdentity({ path: keep, name: 'Smoke', email: 'smoke@example.com', everywhere: false });
      const mine = await F.protoCreate({ root: keep, name: 'Smoke keep', stack: 'html' });
      await F.gitCommit({ root: keep, scope: { kind: 'prototype', dir: mine.dir }, message: 'Smoke keep' });
      const notOurs = await refused(F.gitKeepMine({ root: keep, account: '', branch: 'main' }));
      const kept = await F.gitKeepMine({ root: keep, account: '', branch: 'prototype/smoke-keep' });
      return {
        useBadOwner,
        useSignedOut,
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
        readBack: readBackWritten.kind === 'written' ? readBack.join() : '',
        own: ownWritten.kind === 'written' ? JSON.stringify(own) : '',
        kitState: kitState.kind,
        kitUpdate,
        found,
        exists,
        noModule,
        head: /^[0-9a-f]{40}$/.test(head),
        atCommit: Object.keys(atCommit).sort(),
        notCommit,
        onlyThese: Object.keys(onlyThese).sort(),
        keptBuild: keptBuild.kind === 'kept' && keptTweaks.size.value === 3,
        notSnapshot,
        last: last.subject,
        fetched: fetched.kind,
        noPush,
        noPull,
        incoming: incoming.kind,
        readInNotCommit,
        readIn,
        holds,
        holdsNowhere,
        copied,
        renamed: renamed.dir,
        removed: removed.kind,
        notLinked,
        restored,
        picture: picture.startsWith('data:image/png;base64,'),
        badPackage,
        noPackage,
        relativeFolder,
        badRepoName,
        visibility: visibility.kind,
        suggested,
        madeHere: madeHere?.kind === 'repo' ? madeHere.root : '',
        makeTaken,
        nextPath,
        listSignedOut,
        cloneBadOwner,
        cloneTaken,
        cloneSignedOut,
        gitCloneBadOwner,
        gitCloneBadName,
        gitCloneTaken,
        badOwner,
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
    readBackKept: r.readBack === 'a1,b2',
    ownCasesKept:
      r.own ===
      '[{"id":"own-1","name":"Small","values":{},"choices":{},"takes":{},"cards":[],"expect":{"end":"paid","name":"Paid"},"keepsRules":false}]',
    kitNoneForScreens: r.kitState === 'none',
    kitUpdateRefused: /isn’t a process/.test(r.kitUpdate),
    found: r.found.some(f => f.dir === 'prototypes/smoke-flow' && f.name === 'Smoke flow'),
    exists: r.exists,
    noModule: r.noModule === null,
    committed: r.head,
    atCommit: r.atCommit.includes('src/App.tsx') && r.atCommit.includes('index.html'),
    notACommit: /isn't a commit/.test(r.notCommit),
    atCommitOnly: r.onlyThese.join() === 'src/tweaks.json',
    buildKept: r.keptBuild,
    keepNeedsASnapshot: /isn't a snapshot/.test(r.notSnapshot),
    lastChange: r.last === 'Smoke flow',
    fetchWithoutGitHub: r.fetched === 'repo',
    pushNeedsGitHub: /GitHub/.test(r.noPush),
    pullNeedsGitHub: /GitHub/.test(r.noPull),
    nothingToReadIn: r.incoming === 'none',
    readInNeedsCommit: /commit/.test(r.readInNotCommit),
    readInRecorded: r.readIn === true,
    holdsNoBoards: r.holds.boards.length === 0 && r.holds.folders.length === 0,
    holdsNeedsFullPath: /path/i.test(r.holdsNowhere),
    copied: r.copied.dir === 'prototypes/smoke-flow' && r.copied.files > 0,
    renamed: r.renamed === 'prototypes/smoke-renamed',
    removedNothing: r.removed === 'gone',
    projectNotLinkedRefused: /isn’t linked to that repo/.test(r.notLinked),
    restoredFresh: r.restored === 'fresh',
    capture: r.picture,
    packageNameRefused: /“--ignore-scripts=false” isn't a package name npm accepts/.test(r.badPackage),
    noPackagesRefused: /isn't a package name npm accepts/.test(r.noPackage),
    repoNeedsFullPath: /full path/.test(r.relativeFolder),
    repoNameRefused: /letters, numbers, dots, dashes and underscores/.test(r.badRepoName),
    visibilityUnknownSignedOut: r.visibility === 'unknown',
    visibilityOwnerRefused: /owner/.test(r.badOwner),
    suggestsUnderHome:
      r.suggested.kind === 'free' &&
      r.suggested.path === path.join(fs.realpathSync(data), 'fenmyr-projects', 'smoke-project') &&
      r.suggested.shown === '~/fenmyr-projects/smoke-project',
    suggestionMadeARepo: r.madeHere === path.join(fs.realpathSync(data), 'fenmyr-projects', 'smoke-project'),
    madeFolderNotMadeTwice: /git repo/.test(r.makeTaken),
    nextSuggestionFree: r.nextPath === path.join(fs.realpathSync(data), 'fenmyr-projects', 'smoke-project-2'),
    listNeedsSignIn: /Sign in to GitHub as nobody-here|isn't installed/.test(r.listSignedOut),
    cloneOwnerRefused: /owner/.test(r.cloneBadOwner),
    useOwnerRefused: /owner/.test(r.useBadOwner),
    useNeedsSignIn: /Sign in to GitHub as nobody-here|isn't installed/.test(r.useSignedOut),
    cloneNeedsFreeFolder: /git repo|empty/.test(r.cloneTaken),
    cloneNeedsSignIn:
      /Sign in to GitHub as nobody-here|isn't installed/.test(r.cloneSignedOut) && !fs.existsSync(r.nextPath),
    gitCloneOwnerRefused: /owner/.test(r.gitCloneBadOwner),
    gitCloneNameRefused: /isn't a repo on GitHub/.test(r.gitCloneBadName) && !fs.existsSync(r.nextPath),
    gitCloneNeedsFreeFolder: /git repo|empty/.test(r.gitCloneTaken),
    keepNeedsOurBranch: /isn't a branch name Fenmyr makes/.test(r.notOurs),
    keptMine:
      r.kept?.branch === 'prototype/smoke-keep' &&
      r.kept.upstream === 'origin/prototype/smoke-keep' &&
      !!r.kept.head &&
      pushed === r.kept.head,
  });

  // A process prototype is the React starter with the process kit in its src/: made, found as a process, and put back
  // when its engine folder is gone, while plain HTML is refused for it.
  const made = await page.evaluate(async repo => {
    const F = window.Fenmyr,
      codeOf = (p: Promise<unknown>) =>
        p.then(
          () => 'accepted',
          (e: unknown) => String(Reflect.get(Object(e), 'code')),
        );
    const process = await F.protoCreate({ root: repo, name: 'Smoke process', stack: 'react', kind: 'process' });
    const found = (await F.protoFind({ root: repo })).find(f => f.dir === process.dir);
    const html = await codeOf(
      F.protoCreate({ root: repo, name: 'Smoke html process', stack: 'html', kind: 'process' }),
    );
    const screens = await F.protoCreate({ root: repo, name: 'Smoke screens', stack: 'react' });
    return { process, found: found ?? null, html, screens };
  }, repo);
  const at = (file: string) => path.join(repo, made.process.dir, file);
  const kit = ['src/flow.json', 'src/kit.json', 'src/engine/flow.ts', 'src/engine/parse.ts', 'src/App.tsx'];
  const had = kit.every(f => fs.existsSync(at(f)));
  const app = fs.readFileSync(at('src/App.tsx'), 'utf8');
  const noKitFor = (dir: string) => !fs.existsSync(path.join(repo, dir, 'src', 'engine'));
  fs.rmSync(at('src/engine'), { recursive: true });
  const back = await page.evaluate(
    (a: { repo: string; dir: string }) =>
      window.Fenmyr.protoRestore({ root: a.repo, dir: a.dir, name: 'Smoke process', stack: 'react', kind: 'process' }),
    { repo, dir: made.process.dir },
  );
  t.checkAll('repoOpsProcess', {
    created: made.process.dir === 'prototypes/smoke-process' && made.process.kind === 'process',
    reactStack: made.process.stack === 'react',
    kitOnDisk: had,
    kitsApp: /parseFlow/.test(app) && !/Select cards on the board/.test(app),
    foundAsProcess: made.found?.kind === 'process' && made.found.stack === 'react',
    htmlRefused: made.html === 'bad-args',
    htmlLeftNothing: !fs.existsSync(path.join(repo, 'prototypes', 'smoke-html-process')),
    screensHaveNoKit: made.screens.kind === undefined && noKitFor(made.screens.dir),
    restoredFresh: back === 'fresh',
    engineBack: kit.every(f => fs.existsSync(at(f))),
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
